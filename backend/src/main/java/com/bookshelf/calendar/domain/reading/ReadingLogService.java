package com.bookshelf.calendar.domain.reading;

import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.domain.member.MemberRepository;
import com.bookshelf.calendar.domain.userbook.UserBook;
import com.bookshelf.calendar.domain.userbook.UserBookRepository;
import com.bookshelf.calendar.domain.userbook.UserBookStatus;
import java.time.Clock;
import java.time.LocalDate;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 하루 기록 (기획서 4.4, #27). 기록은 그 책의 현재 회독(cycle_no가 가장 큰 회독)에 붙는다.
 * <p>
 * 기록하기(POST)의 락: 트랜잭션의 첫 쿼리로 users 행을, 그다음 user_book 행을 쓰기 잠금한다 (users → user_book 순서 규칙).
 * <ul>
 * <li>user_book 락: 상태 변경·재독도 같은 행을 잠그므로, 기록은 그 요청들이 커밋한 뒤의 상태와 현재 회독을 본다</li>
 * <li>users 락: reading_log INSERT의 FK 검사가 users 행에 공유락을 건다. user_book만 잠그면, users를 먼저 잠근 READING 진입
 * (PAUSED → READING 등)과 서로를 기다려 데드락이 난다. 그래서 INSERT 전에 users를 먼저 쓰기 잠금한다</li>
 * <li>같은 날 중복은 락 아래의 exists로 거른다. 첫 일반 읽기는 findOwnedForUpdate의 소유권 확인(#35)이고 users 락 뒤에 실행된다.
 * 같은 사용자의 기록 INSERT·회독 변경은 users 락 아래라 앞 요청이 커밋한 기록이 보인다 (REPEATABLE READ 스냅샷이 users 락 뒤에
 * 만들어진다). uk(cycle_id, read_date)는 마지막 안전망이다</li>
 * <li>안전망 위반은 트랜잭션 밖에서 잡는다 (UserBookService와 같은 이유: 안에서 잡으면 rollback-only라 커밋 때 실패한다)</li>
 * <li>회독 변경(started_at, current_page)은 원자적 UPDATE로, 기록 INSERT보다 먼저 실행한다. 엔티티로 읽어 비교하면 서재 항목 락을
 * 잡지 않는 PATCH가 올린 current_page를 옛 값과 비교해 덮어쓴다. INSERT 뒤에 UPDATE하면 FK 공유락을 쓰기 락으로 올리다
 * 같은 회독을 기다리는 PATCH와 데드락이 날 수 있다</li>
 * </ul>
 * 수정(PATCH)·삭제(DELETE)는 기록 행만 다루고 상태를 보지 않는다 (끝난 회독의 기록도 고칠 수 있다). 서재 항목 락을 잡지 않으므로
 * current_page는 원자적 UPDATE로 "더 클 때만" 올린다. 줄이거나 지워도 current_page는 내리지 않는다.
 * <p>
 * 수정(PATCH)도 트랜잭션의 첫 쿼리로 users 행을 잠근다 (#28). 서재 삭제가 users → user_book을 잠그고 기록을 지우는데, 락 없는 수정은
 * 일반 읽기로 기록을 본 뒤 삭제가 커밋하면 UPDATE가 0행이 되어 Hibernate가 StaleStateException(500)을 던졌다. users를 먼저
 * 잠그면 삭제와 한 줄로 서고, 락 뒤의 첫 일반 읽기라 삭제가 커밋한 결과를 보고 404가 된다. 기록 삭제(DELETE)는 한 문장이라
 * 0행이면 그대로 404여서 락이 필요 없다.
 */
@Slf4j
@Service
public class ReadingLogService {

	private final ReadingLogRepository readingLogRepository;
	private final ReadingCycleRepository readingCycleRepository;
	private final UserBookRepository userBookRepository;
	private final MemberRepository memberRepository;
	private final Clock clock;
	private final TransactionTemplate transactionTemplate;

	public ReadingLogService(ReadingLogRepository readingLogRepository, ReadingCycleRepository readingCycleRepository,
			UserBookRepository userBookRepository, MemberRepository memberRepository, Clock clock,
			PlatformTransactionManager transactionManager) {
		this.readingLogRepository = readingLogRepository;
		this.readingCycleRepository = readingCycleRepository;
		this.userBookRepository = userBookRepository;
		this.memberRepository = memberRepository;
		this.clock = clock;
		this.transactionTemplate = new TransactionTemplate(transactionManager);
	}

	/** 기록 결과 (상품 정보 없음) */
	public record Saved(Long logId, Long userBookId, int cycleNo, LocalDate readDate, Integer startPage,
			Integer endPage, String memo) {

		static Saved from(ReadingLog log) {
			ReadingCycle cycle = log.getCycle();
			return new Saved(log.getId(), cycle.getUserBook().getId(), cycle.getCycleNo(), log.getReadDate(),
					log.getStartPage(), log.getEndPage(), log.getMemo());
		}

	}

	/** 쪽수·메모. 쪽수 범위와 메모 길이는 요청 단계에서 검증한다 */
	public record Content(Integer startPage, Integer endPage, String memo) {

		/** 공백뿐인 메모는 없는 것으로 저장한다 */
		Content normalized() {
			return new Content(startPage, endPage, (memo == null || memo.isBlank()) ? null : memo);
		}

	}

	/**
	 * @param memberId 로그인 사용자 (세션에서)
	 * @throws BusinessException FUTURE_READ_DATE, NOT_FOUND(없는 id·남의 id), INVALID_LOG_STATUS(WISH·DONE),
	 * READ_DATE_BEFORE_PREVIOUS_CYCLE(회독 2 이상에서 이전 완독일보다 이른 날), LOG_ALREADY_EXISTS(같은 회독·같은 날).
	 * 판단 순서는 미래 날짜 → 404 → 상태 → 이전 회독 → 중복
	 * @throws IllegalStateException READING·PAUSED인데 회독이 없음 (데이터 불일치, 500)
	 */
	public Saved create(Long memberId, Long userBookId, LocalDate readDate, Content content) {
		return create(memberId, userBookId, readDate, content, false);
	}

	/**
	 * 기록하기 + (finished면) 완독 (#94). 기록 저장, 상태 DONE, 회독 완독일 = 기록 날짜(DAY)를 한 트랜잭션으로 처리한다.
	 * 하나라도 실패하면 모두 롤백된다. 완독은 READING·PAUSED 모두 허용한다 ({@link UserBook#finishWithLog}).
	 * @throws BusinessException 기록하기의 예외 전부 + FINISH_BEFORE_LAST_LOG(같은 회독에 기록 날짜보다 뒤의 기록이 있음).
	 * 판단 순서는 미래 날짜 → 404 → 상태 → 이전 회독 → 중복 → 마지막 기록
	 */
	public Saved create(Long memberId, Long userBookId, LocalDate readDate, Content content, boolean finished) {
		if (readDate.isAfter(LocalDate.now(clock))) {
			throw new BusinessException(ErrorCode.FUTURE_READ_DATE);
		}
		Content normalized = content.normalized();
		Long[] cycleId = new Long[1];
		try {
			return transactionTemplate
				.execute(tx -> createLocked(memberId, userBookId, readDate, normalized, finished, cycleId));
		}
		catch (DataIntegrityViolationException e) {
			// 트랜잭션은 이미 롤백됐다. 새 트랜잭션에서 상대가 커밋한 같은 날 기록이 있으면 409, 아니면(FK 위반 등) 그대로
			if (cycleId[0] != null && readingLogRepository.existsByCycleIdAndReadDate(cycleId[0], readDate)) {
				throw new BusinessException(ErrorCode.LOG_ALREADY_EXISTS);
			}
			throw e;
		}
	}

	private Saved createLocked(Long memberId, Long userBookId, LocalDate readDate, Content content, boolean finished,
			Long[] cycleId) {
		lockMember(memberId);
		UserBook userBook = userBookRepository.findOwnedForUpdate(userBookId, memberId)
			.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
		UserBookStatus status = userBook.getStatus();
		if (status != UserBookStatus.READING && status != UserBookStatus.PAUSED) {
			throw new BusinessException(ErrorCode.INVALID_LOG_STATUS);
		}
		ReadingCycle cycle = readingCycleRepository.findTopByUserBookIdOrderByCycleNoDesc(userBook.getId())
			.orElseThrow(() -> {
				log.error("회독 없는 서재 항목 userBookId={} status={}", userBook.getId(), status);
				return new IllegalStateException("회독 없는 " + status + " 서재 항목입니다.");
			});
		cycleId[0] = cycle.getId();
		checkAfterPreviousCycle(userBook.getId(), cycle, readDate);
		if (readingLogRepository.existsByCycleIdAndReadDate(cycle.getId(), readDate)) {
			throw new BusinessException(ErrorCode.LOG_ALREADY_EXISTS);
		}
		// 완독 뒤에 기록이 남으면 2026 책장(완독 월)과 달력 기록이 어긋난다 (#94 결정 2: 409로 거절)
		if (finished && readingLogRepository.findLastReadDate(cycle.getId())
			.filter(last -> last.isAfter(readDate))
			.isPresent()) {
			throw new BusinessException(ErrorCode.FINISH_BEFORE_LAST_LOG);
		}

		// 회독 UPDATE(쓰기 락)를 기록 INSERT(FK 공유락)보다 먼저 실행한다. 둘 다 원자적 UPDATE라 엔티티는 더럽히지 않는다
		readingCycleRepository.pullStartedAt(cycle.getId(), readDate);
		if (content.endPage() != null) {
			readingCycleRepository.raiseCurrentPage(cycle.getId(), content.endPage());
		}
		ReadingLog saved = readingLogRepository.saveAndFlush(
				ReadingLog.create(cycle, readDate, content.startPage(), content.endPage(), content.memo()));
		if (finished) {
			// users 락 아래라 상태 변경·재독과 한 줄로 선다. 회독은 @DynamicUpdate라 완독 컬럼만 UPDATE되고,
			// 위 원자적 UPDATE(started_at·current_page)를 옛 값으로 덮어쓰지 않는다
			userBook.finishWithLog();
			cycle.finish(readDate);
		}
		return Saved.from(saved);
	}

	/**
	 * 이미 완독한 회독에 읽은 날을 추가한다 (#159). 상태와 완독 시점은 바꾸지 않는다.
	 * 기록하기({@link #create})와 나눈 이유: 기록하기는 DONE 책을 409로 막아, 완독한 줄 모르는 오래된 화면이 끝난 회독에 기록하지 않게 한다.
	 * <p>
	 * 기록을 새로 넣는 경로는 모두 users 행 락 아래라 여기서 본 중복 여부가 커밋까지 유지된다.
	 * @throws BusinessException FUTURE_READ_DATE, NOT_FOUND(없는 책·남의 책·없는 회독), CYCLE_NOT_FINISHED,
	 * READ_DATE_BEFORE_PREVIOUS_CYCLE, READ_DATE_AFTER_FINISH, CYCLE_ORDER_CONFLICT, LOG_ALREADY_EXISTS
	 */
	@Transactional
	public Saved addToFinished(Long memberId, Long userBookId, int cycleNo, LocalDate readDate, Content content) {
		checkNotFuture(readDate);
		Content normalized = content.normalized();
		lockMember(memberId);
		UserBook userBook = userBookRepository.findOwnedForUpdate(userBookId, memberId)
			.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
		ReadingCycle cycle = readingCycleRepository.findByUserBookIdAndCycleNo(userBook.getId(), cycleNo)
			.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
		if (cycle.getFinishedAt() == null) {
			throw new BusinessException(ErrorCode.CYCLE_NOT_FINISHED);
		}
		checkAfterPreviousCycle(userBook.getId(), cycle, readDate);
		checkNotAfterFinish(cycle, readDate);
		checkBeforeNextCycle(cycle, readDate);
		if (readingLogRepository.existsByCycleIdAndReadDate(cycle.getId(), readDate)) {
			throw new BusinessException(ErrorCode.LOG_ALREADY_EXISTS);
		}
		// 회독 UPDATE를 기록 INSERT보다 먼저 (클래스 주석의 순서)
		readingCycleRepository.pullStartedAt(cycle.getId(), readDate);
		if (normalized.endPage() != null) {
			readingCycleRepository.raiseCurrentPage(cycle.getId(), normalized.endPage());
		}
		return Saved.from(readingLogRepository.saveAndFlush(ReadingLog.create(cycle, readDate,
				normalized.startPage(), normalized.endPage(), normalized.memo())));
	}

	private void checkNotFuture(LocalDate readDate) {
		if (readDate.isAfter(LocalDate.now(clock))) {
			throw new BusinessException(ErrorCode.FUTURE_READ_DATE);
		}
	}

	/** 끝난 회독의 기록은 완독 시점보다 늦을 수 없다. 달만·해만 아는 완독은 그 달·그 해의 마지막 날까지 */
	private static void checkNotAfterFinish(ReadingCycle cycle, LocalDate readDate) {
		if (cycle.getFinishedAt() != null && readDate.isAfter(cycle.getFinishedOn().latest())) {
			throw new BusinessException(ErrorCode.READ_DATE_AFTER_FINISH);
		}
	}

	/** 다시 읽기 시작한 날보다 늦은 날짜는 앞 회독에 넣을 수 없다 (시작한 그날은 허용) */
	private void checkBeforeNextCycle(ReadingCycle cycle, LocalDate readDate) {
		readingCycleRepository.findByUserBookIdAndCycleNo(cycle.getUserBook().getId(), cycle.getCycleNo() + 1)
			.map(ReadingCycle::getStartedAt)
			.filter(readDate::isAfter)
			.ifPresent(nextStartedAt -> {
				throw new BusinessException(ErrorCode.CYCLE_ORDER_CONFLICT);
			});
	}

	/** users 행을 쓰기 잠금한다 (트랜잭션의 첫 쿼리로 부른다) */
	private void lockMember(Long memberId) {
		// 행이 없으면 다른 기기에서 탈퇴한 뒤의 요청이다 (#124)
		memberRepository.findByIdForUpdate(memberId)
			.orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED));
	}

	/**
	 * 회독 2 이상이면 기록 날짜는 이전 회독 완독일(같은 날 포함) 이후여야 한다. 회독 기간이 겹치면 달력에서 어느 회독의 기록인지
	 * 흐려진다. 이전 회독이 월 단위 완독(MONTH, 빠른 등록)이면 실제 완독일을 모르므로 그 달 1일을 기준으로 해서 그 달의 기록은 허용한다.
	 * 연 단위 완독(YEAR, #47)도 같은 이유로 그 해 1월 1일을 기준으로 한다.
	 * 회독 1에는 하한이 없다 (시작일보다 이른 날이면 시작일을 앞당긴다).
	 */
	private void checkAfterPreviousCycle(Long userBookId, ReadingCycle cycle, LocalDate readDate) {
		if (cycle.getCycleNo() <= 1) {
			return;
		}
		ReadingCycle previous = readingCycleRepository.findByUserBookIdAndCycleNo(userBookId, cycle.getCycleNo() - 1)
			.orElse(null);
		if (previous == null || previous.getFinishedAt() == null) {
			// 재독은 이전 회독이 끝났을 때만 생기므로 정상 데이터에서는 오지 않는다. 기록은 막지 않는다
			log.warn("이전 회독 완독일 없음 userBookId={} cycleNo={}", userBookId, cycle.getCycleNo());
			return;
		}
		// enum switch 식: 정밀도가 늘면 여기서 컴파일 에러가 나서 하한 규칙을 빠뜨리지 않는다
		LocalDate finishedAt = previous.getFinishedAt();
		LocalDate lowerBound = switch (previous.getFinishedPrecision()) {
			// null: 완독일은 있는데 정밀도가 없는 행 (정상 데이터에서는 오지 않는다). 예전처럼 DAY로 본다
			case null -> finishedAt;
			case DAY -> finishedAt;
			case MONTH -> finishedAt.withDayOfMonth(1);
			case YEAR -> finishedAt.withDayOfYear(1);
		};
		if (readDate.isBefore(lowerBound)) {
			throw new BusinessException(ErrorCode.READ_DATE_BEFORE_PREVIOUS_CYCLE);
		}
	}

	/** 쪽수·메모만 고친다 (날짜는 그대로) */
	@Transactional
	public Saved update(Long memberId, Long logId, Content content) {
		return update(memberId, logId, null, content);
	}

	/**
	 * 쪽수·메모 전체 교체 (보내지 않았거나 null이면 지움) + 읽은 날짜 옮기기 (#159). 책은 바꾸지 않는다. 상태와 관계없이 허용한다.
	 * @param readDate 옮길 날짜. null이면 날짜를 바꾸지 않는다
	 * @throws BusinessException NOT_FOUND(없는 id·남의 id), 날짜를 옮길 때 {@link #move}의 예외
	 */
	@Transactional
	public Saved update(Long memberId, Long logId, LocalDate readDate, Content content) {
		if (readDate != null) {
			checkNotFuture(readDate);
		}
		Content normalized = content.normalized();
		// users 행 락 (첫 쿼리, #28). 서재 삭제와 한 줄로 서고, 아래 기록 조회의 스냅샷이 락 뒤에 만들어진다
		lockMember(memberId);
		ReadingLog readingLog = readingLogRepository.findWithCycleByIdAndUserId(logId, memberId)
			.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
		if (readDate != null && !readDate.equals(readingLog.getReadDate())) {
			move(readingLog, readDate);
		}
		readingLog.update(normalized.startPage(), normalized.endPage(), normalized.memo());
		if (normalized.endPage() != null) {
			readingCycleRepository.raiseCurrentPage(readingLog.getCycle().getId(), normalized.endPage());
		}
		return Saved.from(readingLog);
	}

	/**
	 * 기록을 다른 날로 옮긴다 (#159). 완독한 날(DAY)의 기록이면 완독일도 함께 옮긴다 (두 책장의 날짜가 어긋나지 않게).
	 * 이른 날로 옮기면 시작일도 앞당긴다. 회독과 기록을 바꾸는 경로는 모두 users 행 락 아래라 여기서 확인한 값이 커밋까지 유지된다
	 * (기록 삭제만 락이 없지만, 기록이 줄어드는 것은 이 규칙들을 깨지 않는다).
	 * @throws BusinessException READ_DATE_BEFORE_PREVIOUS_CYCLE, CYCLE_ORDER_CONFLICT, LOG_ALREADY_EXISTS,
	 * READ_DATE_AFTER_FINISH, FINISH_BEFORE_LAST_LOG(완독일이 함께 옮겨지는데 더 늦은 기록이 있음)
	 */
	private void move(ReadingLog readingLog, LocalDate readDate) {
		ReadingCycle cycle = readingLog.getCycle();
		checkAfterPreviousCycle(cycle.getUserBook().getId(), cycle, readDate);
		checkBeforeNextCycle(cycle, readDate);
		if (readingLogRepository.existsByCycleIdAndReadDate(cycle.getId(), readDate)) {
			throw new BusinessException(ErrorCode.LOG_ALREADY_EXISTS);
		}
		if (FinishedOn.ofDay(readingLog.getReadDate()).equals(cycle.getFinishedOn())) {
			if (readingLogRepository.findLastReadDateExcept(cycle.getId(), readingLog.getId())
				.filter(last -> last.isAfter(readDate))
				.isPresent()) {
				throw new BusinessException(ErrorCode.FINISH_BEFORE_LAST_LOG);
			}
			cycle.finish(readDate);
		}
		else {
			checkNotAfterFinish(cycle, readDate);
		}
		readingCycleRepository.pullStartedAt(cycle.getId(), readDate);
		readingLog.moveTo(readDate);
	}

	/**
	 * 기록 하나를 하드 삭제한다. 회독의 current_page·started_at은 그대로 둔다.
	 * @throws BusinessException NOT_FOUND(없는 id·남의 id)
	 */
	@Transactional
	public void delete(Long memberId, Long logId) {
		if (readingLogRepository.deleteByIdAndUserId(logId, memberId) == 0) {
			throw new BusinessException(ErrorCode.NOT_FOUND);
		}
	}

}
