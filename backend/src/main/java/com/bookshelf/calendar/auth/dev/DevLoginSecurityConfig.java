package com.bookshelf.calendar.auth.dev;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;

/**
 * local 프로필에서만 /dev/login 을 열어 주는 별도 필터 체인.
 * 다른 프로필에서는 이 체인이 없으므로 /dev/login 은 기본 체인에서 인증이 필요한 경로(401)가 된다.
 */
@Profile("local")
@Configuration(proxyBeanMethods = false)
public class DevLoginSecurityConfig {

	@Bean
	@Order(0)
	SecurityFilterChain devLoginSecurityFilterChain(HttpSecurity http) throws Exception {
		http
			.securityMatcher("/dev/login")
			.authorizeHttpRequests(auth -> auth.anyRequest().permitAll());
		return http.build();
	}

}
