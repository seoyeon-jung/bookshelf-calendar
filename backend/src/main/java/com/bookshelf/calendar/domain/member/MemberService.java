package com.bookshelf.calendar.domain.member;

import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class MemberService {

	private final MemberRepository memberRepository;

	/**
	 * 소셜 계정으로 Member를 찾고, 없으면 만든다. 반환값은 memberId.
	 *
	 * 같은 계정의 첫 로그인이 동시에 들어오면 둘 다 "없음"을 보고 INSERT 할 수 있다.
	 * 이때 UNIQUE(oauth_provider, oauth_id)가 하나만 통과시키고, 나머지는 예외를 받은 뒤 이미 커밋된 행을 다시 읽는다.
	 * 그래서 이 메서드에는 일부러 @Transactional을 걸지 않는다:
	 * save는 자기 트랜잭션에서 끝나고(실패하면 그 트랜잭션만 롤백), 재조회는 새 트랜잭션에서 상대가 커밋한 행을 본다.
	 */
	public Long findOrCreate(String oauthProvider, String oauthId, String nickname) {
		return memberRepository.findByOauthProviderAndOauthId(oauthProvider, oauthId)
			.map(Member::getId)
			.orElseGet(() -> create(oauthProvider, oauthId, nickname));
	}

	private Long create(String oauthProvider, String oauthId, String nickname) {
		try {
			return memberRepository.save(Member.create(nickname, oauthProvider, oauthId)).getId();
		} catch (DataIntegrityViolationException e) {
			return memberRepository.findByOauthProviderAndOauthId(oauthProvider, oauthId)
				.map(Member::getId)
				.orElseThrow(() -> e);
		}
	}

	@Transactional(readOnly = true)
	public Optional<Member> findById(Long memberId) {
		return memberRepository.findById(memberId);
	}

	/** 닉네임을 바꾼다 (#111). 다시 로그인해도 findOrCreate는 기존 회원의 닉네임을 건드리지 않아 유지된다 */
	@Transactional
	public Optional<Member> changeNickname(Long memberId, String nickname) {
		Optional<Member> member = memberRepository.findById(memberId);
		member.ifPresent(m -> m.changeNickname(nickname));
		return member;
	}

	/** 서재 디자인을 바꾼다 (#146) */
	@Transactional
	public Optional<Member> changeShelfTheme(Long memberId, ShelfTheme shelfTheme) {
		Optional<Member> member = memberRepository.findById(memberId);
		member.ifPresent(m -> m.changeShelfTheme(shelfTheme));
		return member;
	}

	/** 프로필 캐릭터를 바꾼다 (#146). null이면 달마다 그 달의 띠 동물 */
	@Transactional
	public Optional<Member> changeAvatar(Long memberId, Avatar avatar) {
		Optional<Member> member = memberRepository.findById(memberId);
		member.ifPresent(m -> m.changeAvatar(avatar));
		return member;
	}

}
