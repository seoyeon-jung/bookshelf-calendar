package com.bookshelf.calendar.domain.member;

import static org.assertj.core.api.Assertions.assertThat;

import com.bookshelf.calendar.TestcontainersConfiguration;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;

/**
 * 첫 로그인 시 Member 생성 / 재로그인 시 재사용.
 * 동시 첫 로그인은 실제 커밋이 일어나야 UNIQUE 충돌이 재현되므로 @Transactional 롤백 없이 실행하고 직접 정리한다.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class MemberServiceTest {

	@Autowired
	MemberService memberService;

	@Autowired
	MemberRepository memberRepository;

	@AfterEach
	void cleanUp() {
		memberRepository.deleteAllInBatch();
	}

	@Test
	void 같은_카카오_id로_두_번_로그인하면_Member는_1명이고_같은_id다() {
		Long first = memberService.findOrCreate("KAKAO", "seq-1", "독자");
		Long second = memberService.findOrCreate("KAKAO", "seq-1", "독자");

		assertThat(second).isEqualTo(first);
		assertThat(memberRepository.count()).isEqualTo(1);
	}

	@Test
	void 처음_로그인하면_PRIVATE_책장으로_생성된다() {
		Long id = memberService.findOrCreate("KAKAO", "new-1", "새독자");

		Member member = memberRepository.findById(id).orElseThrow();
		assertThat(member.getOauthProvider()).isEqualTo("KAKAO");
		assertThat(member.getOauthId()).isEqualTo("new-1");
		assertThat(member.getNickname()).isEqualTo("새독자");
		assertThat(member.getShelfVisibility()).isEqualTo(ShelfVisibility.PRIVATE);
	}

	@Test
	void 같은_카카오_id로_동시에_첫_로그인해도_Member는_1명이고_모두_같은_id를_받는다() throws Exception {
		int threads = 5;
		ExecutorService executor = Executors.newFixedThreadPool(threads);
		CountDownLatch ready = new CountDownLatch(threads);
		CountDownLatch start = new CountDownLatch(1);
		List<Future<Long>> futures = new ArrayList<>();
		try {
			for (int i = 0; i < threads; i++) {
				futures.add(executor.submit(() -> {
					ready.countDown();
					start.await();
					return memberService.findOrCreate("KAKAO", "concurrent-1", "동시독자");
				}));
			}
			ready.await(10, TimeUnit.SECONDS);
			start.countDown();

			Set<Long> ids = new HashSet<>();
			for (Future<Long> future : futures) {
				ids.add(future.get(30, TimeUnit.SECONDS));
			}

			assertThat(ids).hasSize(1);
			assertThat(memberRepository.count()).isEqualTo(1);
			assertThat(memberRepository.findByOauthProviderAndOauthId("KAKAO", "concurrent-1"))
				.get().extracting(Member::getId).isEqualTo(ids.iterator().next());
		} finally {
			executor.shutdownNow();
		}
	}

	@Test
	void provider가_다르면_같은_oauth_id라도_다른_Member다() {
		Long kakao = memberService.findOrCreate("KAKAO", "same", "독자");
		Long local = memberService.findOrCreate("LOCAL", "same", "독자");

		assertThat(kakao).isNotEqualTo(local);
	}

}
