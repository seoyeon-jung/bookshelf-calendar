package com.bookshelf.calendar.external.booksearch.yes24;

import com.bookshelf.calendar.external.booksearch.BookSearchClient;
import java.net.http.HttpClient;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.ClientHttpRequestFactory;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/**
 * YES24 클라이언트 구성. 이 프로젝트에는 Boot의 RestClient 자동구성 모듈(spring-boot-restclient)이 없어서
 * RestClient.Builder와 요청 팩토리를 직접 만든다.
 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties({ Yes24Properties.class, Yes24LimitProperties.class })
class Yes24ClientConfig {

	@Bean
	BookSearchClient bookSearchClient(Yes24Properties properties, Yes24LimitProperties limitProperties) {
		RestClient.Builder builder = RestClient.builder().requestFactory(requestFactory(properties));
		return new Yes24BookSearchClient(builder, properties, Yes24CallGuard.system(limitProperties));
	}

	/**
	 * JDK 표준 HttpClient 기반 요청 팩토리. 연결 타임아웃은 HttpClient에, 응답 타임아웃은 요청 팩토리에 건다.
	 */
	static ClientHttpRequestFactory requestFactory(Yes24Properties properties) {
		HttpClient httpClient = HttpClient.newBuilder().connectTimeout(properties.connectTimeout()).build();
		JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
		requestFactory.setReadTimeout(properties.readTimeout());
		return requestFactory;
	}

}
