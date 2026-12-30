package com.bookshelf.calendar.domain.userbook;

import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.domain.reading.CurrentCycle;
import com.bookshelf.calendar.domain.reading.FinishedOn;
import com.bookshelf.calendar.domain.reading.ReadingCycle;
import com.bookshelf.calendar.domain.reading.ReadingCycleRepository;
import com.bookshelf.calendar.domain.reading.ReadingLogRepository;
import java.time.Clock;
import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 완독한 날 고치기 (#159): 끝난 회독의 완독 시점을 날짜(DAY)·달(MONTH)·해(YEAR)로 바꾼다. 상태와 하루 기록은 바꾸지 않는다.
 * <p>
 * 락 순서는 다른 쓰기와 같다 (users → user_book). 기록 추가·수정, 재독, 삭제도 users를 먼저 잠그므로
 * 여기서 확인한 마지막 기록·앞뒤 회독이 커밋할 때까지 바뀌지 않는다.
 */
@Service
@RequiredArgsConstructor
public class FinishedDateService {

	private final UserBookRepository userBookRepository;
	private final ReadingCycleRepository readingCycleRepository;
	private final ReadingLogRepository readingLogRepository;
	private final ReadingLimitGuard readingLimitGuard;
	private final Clock clock;

	/**
	 * 달만·해만 아는 완독은 "그 안의 어느 날"이므로, 그 기간 전체가 규칙을 어길 때만 거절한다.
	 * @param memberId 로그인 사용자 (세션에서)
	 * @throws BusinessException INVALID_REQUEST(2000-01-01 이전이거나 오늘(KST) 이후), NOT_FOUND(없는 책·남의 책·없는 회독),
	 * CYCLE_NOT_FINISHED, FINISH_BEFORE_LAST_LOG, CYCLE_ORDER_CONFLICT. 판단 순서도 같다
	 */
	@Transactional
	public CurrentCycle change(Long memberId, Long userBookId, int cycleNo, FinishedOn finishedOn) {
		if (finishedOn.date().isBefore(UserBookService.QUICK_DONE_MIN_DATE)
				|| finishedOn.date().isAfter(LocalDate.now(clock))) {
			throw new BusinessException(ErrorCode.INVALID_REQUEST);
		}
		// 10권 확인은 필요 없고 users 락만 쓴다 (빠른 등록과 같음)
		readingLimitGuard.lock(memberId);
		UserBook userBook = userBookRepository.findOwnedForUpdate(userBookId, memberId)
			.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
		ReadingCycle cycle = readingCycleRepository.findByUserBookIdAndCycleNo(userBook.getId(), cycleNo)
			.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
		if (cycle.getFinishedAt() == null) {
			throw new BusinessException(ErrorCode.CYCLE_NOT_FINISHED);
		}
		LocalDate latest = finishedOn.latest();
		if (readingLogRepository.findLastReadDate(cycle.getId()).filter(last -> last.isAfter(latest)).isPresent()) {
			throw new BusinessException(ErrorCode.FINISH_BEFORE_LAST_LOG);
		}
		boolean beforePrevious = readingCycleRepository.findByUserBookIdAndCycleNo(userBook.getId(), cycleNo - 1)
			.map(ReadingCycle::getFinishedAt)
			.filter(latest::isBefore)
			.isPresent();
		boolean afterNext = readingCycleRepository.findByUserBookIdAndCycleNo(userBook.getId(), cycleNo + 1)
			.map(ReadingCycle::getStartedAt)
			.filter(finishedOn.date()::isAfter)
			.isPresent();
		if (beforePrevious || afterNext) {
			throw new BusinessException(ErrorCode.CYCLE_ORDER_CONFLICT);
		}
		cycle.changeFinishedOn(finishedOn);
		return CurrentCycle.from(cycle);
	}

}
