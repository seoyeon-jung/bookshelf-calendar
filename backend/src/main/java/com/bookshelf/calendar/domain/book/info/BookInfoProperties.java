package com.bookshelf.calendar.domain.book.info;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 도서 정보 조회 설정 (app.book-info.*).
 * @param cacheTtl 캐시 보관 시간 (쓴 시점부터)
 * @param cacheMaxSize 캐시 최대 권수
 * @param lookupTimeout 여러 권 조회 시 기다리는 최대 시간
 * @param maxItems 한 번에 조회할 수 있는 최대 권수
 */
@ConfigurationProperties("app.book-info")
public record BookInfoProperties(Duration cacheTtl, long cacheMaxSize, Duration lookupTimeout, int maxItems) {
}
