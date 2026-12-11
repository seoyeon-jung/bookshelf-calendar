package com.bookshelf.calendar.domain.userbook;

import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.domain.reading.ReadingCycleRepository;
import com.bookshelf.calendar.domain.reading.ReadingLogRepository;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 서재에서 책 삭제 (기획서 4.2, #28). 하드 삭제이며 그 책의 회독·하루 기록까지 함께 지운다. book 행은 다른 사용자와 공유하는
 * 식별자라 지우지 않는다.
 * <p>
 * JPA cascade REMOVE를 쓰지 않는다 (엔티티마다 DELETE를 보내 기록 수만큼 느려진다). 한 트랜잭션에서
 * reading_log → reading_cycle → user_book 순서로 JPQL 벌크 DELETE를 실행해, 기록 수와 관계없이 문장 수가 일정하다.
 * <p>
 * 락: 트랜잭션의 첫 쿼리로 users 행을, 그다음 user_book 행을 쓰기 잠금한다 (users → user_book 순서 규칙).
 * <ul>
 * <li>기록하기·상태 변경·재독·기록 수정도 users를 먼저 잠그므로, 같은 사용자의 요청은 users에서 한 줄로 선다. 삭제가 먼저 끝나면
 * 뒤 요청은 서재 항목(또는 기록)을 찾지 못해 404, 뒤에 오면 앞 요청이 만든 회독·기록까지 지운다 (고아 기록·FK 오류가 없다)</li>
 * <li>첫 일반 읽기는 findOwnedForUpdate의 소유권 확인(#35)이고 users 락 뒤에 실행되므로 스냅샷이 users 락 뒤에 만들어진다.
 * 회독 INSERT는 모두 users 락 아래에서만 일어나므로(WISH→READING, 재독) 읽은 id 목록에 빠진 회독이 없다</li>
 * <li>회독 id를 먼저 읽고 기록을 IN으로 지운다. 기록(log) → 회독(cycle) 순서로 잠가, 서재 항목 락 없이 log → cycle을
 * 잠그는 기록 수정과 순서가 같다</li>
 * </ul>
 * 미리보기는 확인창 문구용이라 락을 잡지 않는다. 미리보기와 삭제 사이에 기록이 늘어도 삭제는 그 기록까지 지운다.
 */
@Service
@RequiredArgsConstructor
public class UserBookDeleteService {

	private final UserBookRepository userBookRepository;
	private final ReadingCycleRepository readingCycleRepository;
	private final ReadingLogRepository readingLogRepository;
	private final ReadingLimitGuard readingLimitGuard;

	/** 삭제될 기록·회독 수 (확인창 "독서 기록 N개도 함께 삭제됩니다"용) */
	public record Preview(long logCount, long cycleCount) {
	}

	/**
	 * @param memberId 로그인 사용자 (세션에서)
	 * @throws BusinessException NOT_FOUND(없는 id·남의 id)
	 */
	@Transactional(readOnly = true)
	public Preview preview(Long memberId, Long userBookId) {
		if (!userBookRepository.existsByIdAndUserId(userBookId, memberId)) {
			throw new BusinessException(ErrorCode.NOT_FOUND);
		}
		return new Preview(readingLogRepository.countByUserBookId(userBookId),
				readingCycleRepository.countByUserBookId(userBookId));
	}

	/**
	 * @param memberId 로그인 사용자 (세션에서)
	 * @throws BusinessException NOT_FOUND(없는 id·남의 id·이미 지운 id)
	 */
	@Transactional
	public void delete(Long memberId, Long userBookId) {
		// users 행 락 (첫 쿼리). 10권 확인은 하지 않고 락만 쓴다
		readingLimitGuard.lock(memberId);
		userBookRepository.findOwnedForUpdate(userBookId, memberId)
			.orElseThrow(() -> new BusinessException(ErrorCode.NOT_FOUND));
		List<Long> cycleIds = readingCycleRepository.findIdsByUserBookId(userBookId);
		if (!cycleIds.isEmpty()) {
			readingLogRepository.bulkDeleteByCycleIdIn(cycleIds);
		}
		readingCycleRepository.bulkDeleteByUserBookId(userBookId);
		userBookRepository.bulkDeleteById(userBookId);
	}

}
