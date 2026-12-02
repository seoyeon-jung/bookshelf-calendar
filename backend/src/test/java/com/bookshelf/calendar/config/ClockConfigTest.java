package com.bookshelf.calendar.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.ZoneId;
import org.junit.jupiter.api.Test;

/** "오늘"은 서버 JVM 시간대와 관계없이 한국 날짜(KST) 기준이다 */
class ClockConfigTest {

	@Test
	void Clock_빈은_Asia_Seoul_시간대다() {
		assertThat(new ClockConfig().clock().getZone()).isEqualTo(ZoneId.of("Asia/Seoul"));
	}

}
