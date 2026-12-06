package com.bookshelf.calendar.auth.dev;

import com.bookshelf.calendar.domain.member.MemberService;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * local 프로필에서만 개발용 시드 계정을 만든다. 이미 있으면 그대로 둔다.
 * oauth_provider = LOCAL 이라 카카오 계정(KAKAO)과 섞이지 않는다.
 */
@Profile("local")
@Component
@RequiredArgsConstructor
public class LocalSeedMemberRunner implements ApplicationRunner {

	public static final String PROVIDER = "LOCAL";
	public static final String OAUTH_ID = "seed";
	public static final String NICKNAME = "개발용 독자";

	private final MemberService memberService;

	@Override
	public void run(ApplicationArguments args) {
		memberService.findOrCreate(PROVIDER, OAUTH_ID, NICKNAME);
	}

}
