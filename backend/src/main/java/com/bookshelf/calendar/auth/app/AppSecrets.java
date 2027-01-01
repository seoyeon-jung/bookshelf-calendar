package com.bookshelf.calendar.auth.app;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;

/** 일회용 코드·토큰에 쓰는 무작위 값과 해시 */
final class AppSecrets {

	private static final SecureRandom RANDOM = new SecureRandom();
	private static final Base64.Encoder BASE64_URL = Base64.getUrlEncoder().withoutPadding();

	private AppSecrets() {
	}

	/** 256비트 무작위 값 (base64url 43자) */
	static String random() {
		byte[] bytes = new byte[32];
		RANDOM.nextBytes(bytes);
		return BASE64_URL.encodeToString(bytes);
	}

	static String sha256Hex(String value) {
		return HexFormat.of().formatHex(sha256(value));
	}

	/** PKCE(RFC 7636)의 S256: BASE64URL(SHA256(verifier)) */
	static String challengeOf(String verifier) {
		return BASE64_URL.encodeToString(sha256(verifier));
	}

	static boolean sameText(String a, String b) {
		// 앞에서부터 몇 글자가 맞았는지 응답 시간으로 드러나지 않게 비교한다
		return MessageDigest.isEqual(a.getBytes(StandardCharsets.UTF_8), b.getBytes(StandardCharsets.UTF_8));
	}

	private static byte[] sha256(String value) {
		try {
			return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
		} catch (NoSuchAlgorithmException e) {
			throw new IllegalStateException(e);
		}
	}

}
