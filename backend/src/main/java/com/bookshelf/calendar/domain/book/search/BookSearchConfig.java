package com.bookshelf.calendar.domain.book.search;

import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import com.github.benmanes.caffeine.cache.Ticker;
import java.util.concurrent.Executors;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * 검색 서비스 구성. 로딩용 가상 스레드 executor는 빈으로 노출하지 않는다 (BookInfoConfig와 같은 이유: Executor 빈이 생기면
 * Boot 기본 작업 executor 자동구성이 꺼질 수 있음). 서비스가 직접 들고 종료 시 close()로 정리한다.
 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(BookSearchProperties.class)
class BookSearchConfig {

	@Bean(destroyMethod = "close")
	BookSearchService bookSearchService(BookSearchClient bookSearchClient, BookSearchProperties properties) {
		return new BookSearchService(bookSearchClient, properties, Executors.newVirtualThreadPerTaskExecutor(),
				Ticker.systemTicker());
	}

}
