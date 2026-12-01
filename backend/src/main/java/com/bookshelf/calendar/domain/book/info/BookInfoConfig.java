package com.bookshelf.calendar.domain.book.info;

import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import com.github.benmanes.caffeine.cache.Ticker;
import java.util.concurrent.Executors;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * 도서 정보 조회 서비스 구성.
 * 로딩용 가상 스레드 executor는 빈으로 노출하지 않는다: Executor 타입 빈이 생기면 Boot의 기본 작업 executor
 * 자동구성이 꺼질 수 있어서, 서비스가 직접 들고 종료 시 close()로 정리한다.
 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(BookInfoProperties.class)
class BookInfoConfig {

	@Bean(destroyMethod = "close")
	BookInfoService bookInfoService(BookSearchClient bookSearchClient, BookInfoProperties properties) {
		return new BookInfoService(bookSearchClient, properties, Executors.newVirtualThreadPerTaskExecutor(),
				Ticker.systemTicker());
	}

}
