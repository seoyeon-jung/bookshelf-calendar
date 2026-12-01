package com.bookshelf.calendar.external.booksearch.yes24;

import java.time.Duration;
import java.time.ZoneId;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * YES24 호출 한도 설정 (app.yes24.limit.*). 기본키 한도: 초당 10건, 일 2만 건.
 * @param permitsPerSecond 초당 최대 호출 수
 * @param maxWait 초당 제한 때문에 기다릴 수 있는 최대 시간. 넘으면 호출하지 않고 한도 초과로 처리
 * @param dailyResetZone 일일 한도가 초기화되는 자정의 시간대
 */
@ConfigurationProperties("app.yes24.limit")
public record Yes24LimitProperties(int permitsPerSecond, Duration maxWait, ZoneId dailyResetZone) {

	/** 설정 없이 클라이언트를 만들 때(기존 생성자) 쓰는 기본값. application.yml 값과 같다 */
	static Yes24LimitProperties defaults() {
		return new Yes24LimitProperties(10, Duration.ofSeconds(3), ZoneId.of("Asia/Seoul"));
	}

}
