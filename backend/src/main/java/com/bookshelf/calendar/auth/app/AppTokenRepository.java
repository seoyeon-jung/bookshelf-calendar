package com.bookshelf.calendar.auth.app;

import java.time.LocalDateTime;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AppTokenRepository extends JpaRepository<AppToken, Long> {

	Optional<AppToken> findByTokenHash(String tokenHash);

	@Modifying
	@Query("update AppToken t set t.expiresAt = :expiresAt where t.id = :id")
	int extend(@Param("id") Long id, @Param("expiresAt") LocalDateTime expiresAt);

	@Modifying
	@Query("delete from AppToken t where t.tokenHash = :tokenHash")
	int bulkDeleteByTokenHash(@Param("tokenHash") String tokenHash);

	@Modifying
	@Query("delete from AppToken t where t.userId = :userId and t.expiresAt <= :now")
	int bulkDeleteExpired(@Param("userId") Long userId, @Param("now") LocalDateTime now);

	/** 회원의 토큰을 모두 지운다 (회원 탈퇴). 모든 기기에서 로그아웃된다 */
	@Modifying(flushAutomatically = true)
	@Query("delete from AppToken t where t.userId = :userId")
	int bulkDeleteByUserId(@Param("userId") Long userId);

}
