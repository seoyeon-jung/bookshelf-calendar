package com.bookshelf.calendar.domain.member;

import com.bookshelf.calendar.auth.app.AppTokenRepository;
import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
import com.bookshelf.calendar.domain.book.BookRepository;
import com.bookshelf.calendar.domain.reading.ReadingCycleRepository;
import com.bookshelf.calendar.domain.reading.ReadingLogRepository;
import com.bookshelf.calendar.domain.userbook.UserBookRepository;
import com.bookshelf.calendar.external.kakao.KakaoUnlinkClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 회원 탈퇴 (#124). 회원과 그 회원이 만든 데이터를 하드 삭제한 뒤 카카오 연결을 끊는다.
 * <p>
 * 삭제: 한 트랜잭션에서 reading_log → reading_cycle → user_book → 본인의 CUSTOM 책 → app_token → users 순서로 벌크 DELETE 한다
 * (FK가 RESTRICT라 자식부터, JPA cascade 없이 문장 6개). 하나라도 실패하면 모두 롤백된다. YES24 책(book)은 여러 회원이 함께 쓰는
 * 식별자라 남긴다.
 * <p>
 * 락: 첫 쿼리로 users 행을 쓰기 잠금한다 (users → user_book 순서 규칙). 같은 회원의 다른 쓰기는 users 락(또는 FK 공유락)에서
 * 줄을 서므로, 먼저 끝난 쓰기는 함께 지워지고 나중에 온 쓰기는 회원 행이 없어 401이 된다.
 * <p>
 * 카카오: 커밋한 뒤 트랜잭션 밖에서 부른다. 트랜잭션 안에서 외부 응답을 기다리면 그동안 행 락과 DB 커넥션을 쥐고 있게 된다.
 * 실패해도 탈퇴는 유지한다 (내 기록을 지우는 것이 카카오 장애에 막히지 않게).
 */
@Service
public class MemberWithdrawService {

	private static final String KAKAO = "KAKAO";

	private final MemberRepository memberRepository;
	private final BookRepository bookRepository;
	private final UserBookRepository userBookRepository;
	private final ReadingCycleRepository readingCycleRepository;
	private final ReadingLogRepository readingLogRepository;
	private final AppTokenRepository appTokenRepository;
	private final KakaoUnlinkClient kakaoUnlinkClient;
	private final TransactionTemplate transactionTemplate;

	public MemberWithdrawService(MemberRepository memberRepository, BookRepository bookRepository,
			UserBookRepository userBookRepository, ReadingCycleRepository readingCycleRepository,
			ReadingLogRepository readingLogRepository, AppTokenRepository appTokenRepository,
			KakaoUnlinkClient kakaoUnlinkClient,
			PlatformTransactionManager transactionManager) {
		this.memberRepository = memberRepository;
		this.bookRepository = bookRepository;
		this.userBookRepository = userBookRepository;
		this.readingCycleRepository = readingCycleRepository;
		this.readingLogRepository = readingLogRepository;
		this.appTokenRepository = appTokenRepository;
		this.kakaoUnlinkClient = kakaoUnlinkClient;
		this.transactionTemplate = new TransactionTemplate(transactionManager);
	}

	private record SocialAccount(String provider, String id) {
	}

	/**
	 * @param memberId 로그인 사용자 (세션에서)
	 * @return 카카오 연결까지 정리됐으면 true. false면 데이터는 지워졌지만 카카오 쪽 연결이 남아 있을 수 있다
	 * @throws BusinessException UNAUTHORIZED(이미 탈퇴한 회원)
	 */
	public boolean withdraw(Long memberId) {
		SocialAccount account = transactionTemplate.execute(tx -> deleteAll(memberId));
		// 개발용 로그인(LOCAL)은 끊을 카카오 연결이 없다
		return !KAKAO.equals(account.provider()) || kakaoUnlinkClient.unlink(account.id());
	}

	private SocialAccount deleteAll(Long memberId) {
		Member member = memberRepository.findByIdForUpdate(memberId)
			.orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED));
		SocialAccount account = new SocialAccount(member.getOauthProvider(), member.getOauthId());
		readingLogRepository.bulkDeleteByUserId(memberId);
		readingCycleRepository.bulkDeleteByUserId(memberId);
		userBookRepository.bulkDeleteByUserId(memberId);
		bookRepository.bulkDeleteCustomByOwnerId(memberId);
		appTokenRepository.bulkDeleteByUserId(memberId);
		memberRepository.bulkDeleteById(memberId);
		return account;
	}

}
