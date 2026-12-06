package com.bookshelf.calendar.config;

import java.time.Clock;
import java.time.ZoneId;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * "오늘"을 정하는 시계. 회독 시작일·완독일은 한국 날짜(KST) 기준이다.
 * 서버 JVM 시간대(배포 환경은 UTC일 수 있음)에 기대지 않도록 시간대를 명시하고, 주입받아 쓰게 해 테스트에서 바꿀 수 있게 한다.
 */
@Configuration(proxyBeanMethods = false)
public class ClockConfig {

	public static final ZoneId SERVICE_ZONE = ZoneId.of("Asia/Seoul");

	@Bean
	public Clock clock() {
		return Clock.system(SERVICE_ZONE);
	}

}
