package com.bookshelf.calendar.domain.member;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface MemberRepository extends JpaRepository<Member, Long> {

	Optional<Member> findByOauthProviderAndOauthId(String oauthProvider, String oauthId);

	/**
	 * 사용자 행을 쓰기 잠금으로 읽는다 (SELECT ... FOR UPDATE). 같은 사용자의 READING 진입을 한 줄로 세우는 데 쓴다
	 * (ReadingLimitGuard). 트랜잭션 안에서만 의미가 있다 (밖이면 문장이 끝나며 락이 풀린다).
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	@Query("select m from Member m where m.id = :id")
	Optional<Member> findByIdForUpdate(@Param("id") Long id);

	/** 회원 행을 지운다 (회원 탈퇴, #124). 이 회원을 가리키는 행을 모두 지운 뒤 마지막에 부른다 */
	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("delete from Member m where m.id = :id")
	int bulkDeleteById(@Param("id") Long id);

}
