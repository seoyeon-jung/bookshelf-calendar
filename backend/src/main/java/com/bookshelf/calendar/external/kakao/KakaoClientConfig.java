package com.bookshelf.calendar.external.kakao;

import java.net.http.HttpClient;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/** 카카오 클라이언트 구성. YES24와 같은 방식으로 타임아웃이 있는 RestClient를 직접 만든다 */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(KakaoProperties.class)
class KakaoClientConfig {

	@Bean
	KakaoUnlinkClient kakaoUnlinkClient(KakaoProperties properties) {
		HttpClient httpClient = HttpClient.newBuilder().connectTimeout(properties.connectTimeout()).build();
		JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
		requestFactory.setReadTimeout(properties.readTimeout());
		return new KakaoUnlinkClient(RestClient.builder().requestFactory(requestFactory), properties);
	}

}
