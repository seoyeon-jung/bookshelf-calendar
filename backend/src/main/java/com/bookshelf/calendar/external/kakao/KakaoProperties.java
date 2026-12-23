package com.bookshelf.calendar.external.kakao;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 카카오 REST API 설정 (app.kakao.*). 어드민 키는 환경변수 KAKAO_ADMIN_KEY에서 온다.
 * @param baseUrl 예: https://kapi.kakao.com
 * @param adminKey 비어 있으면 호출하지 않는다 (.env 없는 CI에서도 컨텍스트는 뜬다)
 * @param connectTimeout 연결 타임아웃
 * @param readTimeout 응답 타임아웃
 */
@ConfigurationProperties("app.kakao")
public record KakaoProperties(String baseUrl, String adminKey, Duration connectTimeout, Duration readTimeout) {

	boolean hasAdminKey() {
		return adminKey != null && !adminKey.isBlank();
	}

	/** 키가 로그·오류 메시지에 찍히지 않도록 가린다 */
	@Override
	public String toString() {
		return "KakaoProperties[baseUrl=" + baseUrl + ", adminKey=" + (hasAdminKey() ? "****" : "(empty)")
				+ ", connectTimeout=" + connectTimeout + ", readTimeout=" + readTimeout + "]";
	}

}
