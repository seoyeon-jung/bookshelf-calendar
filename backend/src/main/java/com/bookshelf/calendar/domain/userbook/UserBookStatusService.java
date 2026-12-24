package com.bookshelf.calendar.domain.userbook;

import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.domain.reading.CurrentCycle;
import com.bookshelf.calendar.domain.reading.ReadingCycle;
import com.bookshelf.calendar.domain.reading.ReadingCycleRepository;
import java.time.Clock;
import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 서재 상태 변경 (기획서 4.2). 허용 전이는 UserBookStatus의 전이표, 회독 부수효과는 여기서 처리한다.
 * <ul>
 * <li>WISH → READING: 회독 1 생성, started_at = 오늘(KST)</li>
 * <li>READING ↔ PAUSED: 같은 회독 유지</li>
 * <li>READING → DONE: 현재 회독 finished_at = 오늘(KST), finished_precision = DAY</li>
 * </ul>
 * 외부 호출이 없어 메서드 전체를 하나의 짧은 트랜잭션으로 둔다.
 * <p>
 * 동시성: user_book 행을 비관적 락(FOR UPDATE)으로 읽는다. 락이 없으면 같은 항목의 동시 요청이 둘 다 옛 상태를 보고
 * 각자 써서 상태와 회독이 어긋난다 (예: DONE과 PAUSED가 둘 다 성공해 PAUSED인데 완독일이 있음).
 * uk(user_book_id, cycle_no)는 회독 중복만 막고, 이런 덮어쓰기는 막지 못한다.
 * <p>
 * 락 순서 규칙: 한 트랜잭션에서 여러 행을 잠글 때는 항상 users → user_book 순서로 잠근다. 어떤 상태로 바꾸든 users 행을
 * 이 트랜잭션의 첫 쿼리로 잠근 뒤 user_book을 잠근다. 10권 제한(#18) 확인은 READING으로 바꿀 때만 한다.
 * <p>
 * DONE·PAUSED로 바꿀 때도 users를 먼저 잠그는 이유 (#27에서 발견): 완독은 회독의 finished_at을 쓰는데, 이 컬럼이
 * FK(user_id)로 시작하는 인덱스 idx_reading_cycle_user_id_finished_at에 들어 있어 InnoDB가 FK 검사로 users 행에
 * 공유락을 건다. 예전처럼 user_book만 잠그면 "user_book 쓰기 락 → users 공유락"이 되어, users를 먼저 잠그고 같은
 * user_book을 기다리는 READING 요청·재독·하루 기록과 서로를 기다려 데드락(500)이 났다. 쓰기 락을 원하지 않아도 공유락만으로
 * 순환 대기가 생긴다. 모든 경로를 users → user_book으로 맞추면 같은 사용자의 요청은 users에서 한 줄로 서서 순환이 없다.
 * users 락은 세션의 memberId로만 잡으므로 남의 userBookId를 보내도 자기 행만 잠기고, 응답은 똑같이 404다.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class UserBookStatusService {

	private final UserBookRepository userBookRepository;
	private final ReadingCycleRepository readingCycleRepository;
	private final ReadingLimitGuard readingLimitGuard;
	private final Clock clock;

	/** 변경 결과 (상품 정보 없음) */
	public record Changed(Long userBookId, UserBookStatus status, CurrentCycle currentCycle) {
	}

	/**
	 * @param memberId 로그인 사용자 (세션에서)
	 * @throws BusinessException NOT_FOUND(없는 id·남의 id), INVALID_STATUS_TRANSITION(허용 안 된 전이),
	 * READING_LIMIT_EXCEEDED(READING 10권). 판단 순서는 404 → 전이 → 10권
	 * @throws IllegalStateException READING·PAUSED인데 회독이 없음 (데이터 불일치, 500)
	 */
	@Transactional
	public Changed changeStatus(Long memberId, Long userBookId, UserBookStatus target) {
		// 어떤 상태로 바꾸든 users를 첫 쿼리로 잠근다 (클래스 주석의 락 순서 규칙)
		ReadingLimitGuard.LockedMember locked = readingLimitGuard.lock(memberId);
		UserBook userBook = userBookRepository.findOwnedForUpdate(userBookId, memberId)
			.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
		UserBookStatus from = userBook.getStatus();
		if (target == UserBookStatus.READING && from.canTransitionTo(target)) {
			// changeStatus보다 먼저 센다 (바꾼 뒤 세면 자동 flush로 자기 자신이 포함된다)
			locked.checkReadingLimit();
		}
		userBook.changeStatus(target);

		LocalDate today = LocalDate.now(clock);
		ReadingCycle cycle;
		if (from == UserBookStatus.WISH) {
			cycle = readingCycleRepository.save(ReadingCycle.start(userBook, 1, today));
		}
		else {
			cycle = readingCycleRepository.findTopByUserBookIdOrderByCycleNoDesc(userBook.getId()).orElseThrow(() -> {
				log.error("회독 없는 서재 항목 userBookId={} status={}", userBook.getId(), from);
				return new IllegalStateException("회독 없는 " + from + " 서재 항목입니다.");
			});
			if (target == UserBookStatus.DONE) {
				cycle.finish(today);
			}
		}
		return new Changed(userBook.getId(), userBook.getStatus(), CurrentCycle.from(cycle));
	}

	/**
	 * 재독 (기획서 4.2, #20): DONE → READING, 새 회독(cycle_no = 이전 최대 + 1, started_at = 오늘 KST). 이전 회독은 건드리지 않는다.
	 * <p>
	 * 락: 항상 READING이 되므로 users 행을 이 트랜잭션의 첫 쿼리로 잠근 뒤 user_book을 잠근다 (users → user_book).
	 * 기존 user_book에 회독을 INSERT하는 경로(WISH→READING, 재독)는 모두 users 행 락(과 그 user_book의 쓰기 락) 아래에서 실행되므로
	 * 락을 잡은 뒤 읽은 최대 cycle_no + 1은 다른 트랜잭션과 겹치지 않는다. uk(user_book_id, cycle_no)는 마지막 안전망이다.
	 * 이 트랜잭션의 첫 일반 읽기는 findOwnedForUpdate의 소유권 확인(#35)이고 users 락 뒤에 실행된다. 같은 사용자의 회독 INSERT는
	 * 모두 users 락 아래라, 앞 요청이 커밋한 회독도 보인다 (REPEATABLE READ 스냅샷이 users 락 뒤에 만들어진다).
	 * @param memberId 로그인 사용자 (세션에서)
	 * @throws BusinessException NOT_FOUND(없는 id·남의 id), INVALID_STATUS_TRANSITION(DONE 아님),
	 * READING_LIMIT_EXCEEDED(READING 10권). 판단 순서는 404 → 전이 → 10권
	 * @throws IllegalStateException DONE인데 회독이 없거나 최신 회독이 끝나지 않음 (데이터 불일치, 500)
	 */
	@Transactional
	public Changed reread(Long memberId, Long userBookId) {
		ReadingLimitGuard.LockedMember locked = readingLimitGuard.lock(memberId);
		UserBook userBook = userBookRepository.findOwnedForUpdate(userBookId, memberId)
			.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
		if (userBook.getStatus() != UserBookStatus.DONE) {
			throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
		}
		ReadingCycle last = readingCycleRepository.findTopByUserBookIdOrderByCycleNoDesc(userBook.getId())
			.orElseThrow(() -> {
				log.error("회독 없는 DONE 서재 항목 userBookId={}", userBook.getId());
				return new IllegalStateException("회독 없는 DONE 서재 항목입니다.");
			});
		if (last.getFinishedAt() == null) {
			log.error("최신 회독이 끝나지 않은 DONE 서재 항목 userBookId={} cycleNo={}", userBook.getId(), last.getCycleNo());
			throw new IllegalStateException("최신 회독이 끝나지 않은 DONE 서재 항목입니다.");
		}
		// reread()보다 먼저 센다 (바꾼 뒤 세면 자동 flush로 자기 자신이 포함된다)
		locked.checkReadingLimit();
		userBook.reread();

		ReadingCycle cycle = readingCycleRepository
			.save(ReadingCycle.start(userBook, last.getCycleNo() + 1, LocalDate.now(clock)));
		return new Changed(userBook.getId(), userBook.getStatus(), CurrentCycle.from(cycle));
	}

}
