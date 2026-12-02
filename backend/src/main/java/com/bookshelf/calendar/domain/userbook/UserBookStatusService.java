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
 * 락 순서 규칙: 한 트랜잭션에서 여러 행을 잠글 때는 항상 users → user_book 순서로 잠근다. READING으로 바꿀 때는
 * 10권 제한(#18)을 위해 users 행을 이 트랜잭션의 첫 쿼리로 잠근 뒤 user_book을 잠근다. 다른 상태로 바꿀 때는 users를
 * 잠그지 않는다 (그 트랜잭션은 이후에도 users 쓰기 락을 원하지 않아 순환 대기가 생기지 않는다).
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
		ReadingLimitGuard.LockedMember locked = (target == UserBookStatus.READING) ? readingLimitGuard.lock(memberId)
				: null;
		UserBook userBook = userBookRepository.findByIdAndUserId(userBookId, memberId)
			.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
		UserBookStatus from = userBook.getStatus();
		if (locked != null && from.canTransitionTo(target)) {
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

}
