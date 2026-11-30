package com.bookshelf.calendar.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.data.jpa.repository.config.EnableJpaAuditing;

/**
 * JPA Auditing(@CreatedDate) 활성화.
 * 메인 클래스가 아닌 별도 설정에 두어, @DataJpaTest 같은 슬라이스 테스트에서는 필요할 때만 @Import 한다.
 */
@Configuration(proxyBeanMethods = false)
@EnableJpaAuditing
public class JpaAuditingConfig {
}
