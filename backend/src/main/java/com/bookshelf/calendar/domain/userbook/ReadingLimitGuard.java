package com.bookshelf.calendar.domain.userbook;

import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.domain.member.MemberRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * READING 최대 10권 제한 (기획서 4.3). 책이 READING이 되는 모든 경로(담기, 상태 변경, 이후 재독)가 이 가드를 거친다.
 * <p>
 * 방식: 사용자(users) 행을 비관적 락(SELECT ... FOR UPDATE)으로 잡은 뒤 READING 수를 센다. 같은 사용자의 READING 진입이
 * 한 줄로 서서, 뒤 요청은 앞 요청이 커밋한 결과를 보고 센다 ("센 다음 저장" 사이에 끼어들 수 없다). 다른 사용자는 막지 않는다.
 * <p>
 * 사용 규칙:
 * <ul>
 * <li>{@link #lock}은 트랜잭션 안에서만 부른다 (MANDATORY: 없으면 예외. 트랜잭션 밖이면 락이 문장 끝에 풀려 제한이 조용히 무력화된다)</li>
 * <li>{@link #lock}을 그 트랜잭션의 첫 쿼리로 부른다. InnoDB(REPEATABLE READ)의 일반 SELECT는 트랜잭션의 첫 일반 읽기
 * 시점 스냅샷을 보므로, 락 전에 일반 읽기를 하면 락을 얻은 뒤에도 앞 요청이 커밋한 READING을 못 보고 셀 수 있다</li>
 * <li>락 순서는 항상 users → user_book. user_book을 잠근 뒤 users를 잠그면 데드락이 날 수 있다</li>
 * <li>INSERT보다 먼저 잠근다. user_book·reading_cycle INSERT는 FK 검사로 users 행에 공유락을 걸므로, 공유락을 쥔 뒤 쓰기
 * 락으로 올리려는 두 트랜잭션은 서로를 기다린다</li>
 * </ul>
 * 개수 확인({@link LockedMember#checkReadingLimit})은 {@link #lock}이 돌려준 객체에만 있다. 락 없이 세는 실수를 타입으로
 * 막기 위해서다 (락 → 세기 순서를 호출자가 기억할 필요가 없다).
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ReadingLimitGuard {

	public static final int MAX_READING = 10;

	private final MemberRepository memberRepository;

	private final UserBookRepository userBookRepository;

	/**
	 * 사용자 행을 트랜잭션 끝까지 쓰기 잠금한다. 같은 사용자의 다른 READING 진입은 이 트랜잭션이 끝날 때까지 기다린다.
	 * @param memberId 로그인 사용자 (세션에서. 자기 행만 잠근다)
	 * @throws IllegalStateException 사용자 행이 없음 (세션은 있는데 행이 없는 데이터 불일치, 500)
	 */
	@Transactional(propagation = Propagation.MANDATORY)
	public LockedMember lock(Long memberId) {
		memberRepository.findByIdForUpdate(memberId).orElseThrow(() -> {
			log.error("잠글 사용자 행이 없음 memberId={}", memberId);
			return new IllegalStateException("사용자 행이 없습니다.");
		});
		return new LockedMember(memberId);
	}

	/** users 행 락을 잡은 사용자. 같은 트랜잭션 안에서만 쓴다 */
	public final class LockedMember {

		private final Long memberId;

		private LockedMember(Long memberId) {
			this.memberId = memberId;
		}

		/**
		 * READING이 이미 10권이면 거절한다. 바꿀 항목을 READING으로 바꾸기(flush) 전에 부른다
		 * (JPQL 실행 전 자동 flush로 자기 자신이 개수에 들어가면 10권째가 거절된다).
		 * @throws BusinessException READING_LIMIT_EXCEEDED
		 */
		public void checkReadingLimit() {
			if (userBookRepository.countByUserIdAndStatus(memberId, UserBookStatus.READING) >= MAX_READING) {
				throw new BusinessException(ErrorCode.READING_LIMIT_EXCEEDED);
			}
		}

	}

}
