package com.bookshelf.calendar.external.kakao;

import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

/**
 * 카카오 연결 끊기 (POST /v1/user/unlink, #124). 로그인 때 받은 액세스 토큰은 저장하지 않으므로 어드민 키 방식을 쓴다.
 * 실패해도 예외를 던지지 않고 결과로 알린다: 부르는 시점에는 우리 데이터가 이미 지워져 되돌릴 것이 없다.
 * 로그에는 상태 코드·예외 종류만 남긴다 (키, 카카오 회원번호, 응답 본문은 남기지 않는다).
 */
@Slf4j
public class KakaoUnlinkClient {

	private final RestClient restClient;
	private final boolean hasAdminKey;

	/** @param builder 요청 팩토리(타임아웃)가 설정된 빌더. 테스트에서는 MockRestServiceServer가 묶인 빌더 */
	KakaoUnlinkClient(RestClient.Builder builder, KakaoProperties properties) {
		this.hasAdminKey = properties.hasAdminKey();
		if (hasAdminKey) {
			builder.defaultHeader(HttpHeaders.AUTHORIZATION, "KakaoAK " + properties.adminKey());
		}
		this.restClient = builder.baseUrl(properties.baseUrl()).build();
	}

	/**
	 * @param kakaoUserId 카카오 회원번호
	 * @return 카카오가 성공으로 답했으면 true. 키 없음·거절·장애는 false
	 */
	public boolean unlink(String kakaoUserId) {
		if (!hasAdminKey) {
			log.error("카카오 어드민 키가 설정되지 않아 연결 끊기를 건너뜀");
			return false;
		}
		MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
		form.add("target_id_type", "user_id");
		form.add("target_id", kakaoUserId);
		try {
			restClient.post()
				.uri("/v1/user/unlink")
				.contentType(MediaType.APPLICATION_FORM_URLENCODED)
				.body(form)
				.retrieve()
				.toBodilessEntity();
			return true;
		}
		catch (RestClientResponseException e) {
			log.warn("카카오 연결 끊기 실패 status={}", e.getStatusCode().value());
			return false;
		}
		catch (RestClientException e) {
			log.warn("카카오 연결 끊기 실패 exception={}", e.getClass().getSimpleName());
			return false;
		}
	}

}
