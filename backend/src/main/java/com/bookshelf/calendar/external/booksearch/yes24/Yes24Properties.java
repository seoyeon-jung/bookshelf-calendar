package com.bookshelf.calendar.external.booksearch.yes24;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * YES24 Open API 설정 (app.yes24.*). 키는 환경변수 YES24_API_KEY에서 온다.
 * @param baseUrl 예: https://apis.yes24.com/v1
 * @param apiKey 비어 있으면 호출하지 않고 거부한다 (.env 없는 CI에서도 컨텍스트는 뜬다)
 * @param connectTimeout 연결 타임아웃
 * @param readTimeout 응답 타임아웃
 */
@ConfigurationProperties("app.yes24")
public record Yes24Properties(String baseUrl, String apiKey, Duration connectTimeout, Duration readTimeout) {

	boolean hasApiKey() {
		return apiKey != null && !apiKey.isBlank();
	}

	/** 키가 로그·오류 메시지에 찍히지 않도록 가린다 */
	@Override
	public String toString() {
		return "Yes24Properties[baseUrl=" + baseUrl + ", apiKey=" + (hasApiKey() ? "****" : "(empty)")
				+ ", connectTimeout=" + connectTimeout + ", readTimeout=" + readTimeout + "]";
	}

}
