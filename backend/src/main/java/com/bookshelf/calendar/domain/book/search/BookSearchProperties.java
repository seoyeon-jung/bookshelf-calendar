package com.bookshelf.calendar.domain.book.search;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 검색 결과 캐시 설정 (app.book-search.*).
 * @param cacheTtl 검색 결과 보관 시간 (쓴 시점부터). 검색 결과는 랭킹·판매 상태가 바뀌므로 짧게
 * @param cacheMaxSize 보관할 최대 검색 결과(검색어·page·size 조합) 수
 */
@ConfigurationProperties("app.book-search")
public record BookSearchProperties(Duration cacheTtl, long cacheMaxSize) {
}
