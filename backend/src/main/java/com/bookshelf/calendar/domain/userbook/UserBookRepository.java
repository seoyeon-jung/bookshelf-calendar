package com.bookshelf.calendar.domain.userbook;

import java.util.Collection;
import java.util.List;
import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserBookRepository extends JpaRepository<UserBook, Long> {

	boolean existsByUserIdAndBookId(Long userId, Long bookId);

	/** 상태별 개수. idx_user_book_user_id_status (user_id, status)만 읽는다 */
	long countByUserIdAndStatus(Long userId, UserBookStatus status);

	/**
	 * 내 서재 목록 (user_book + book 식별자만 DTO로). 최근 담은 순, created_at은 초 단위라 같은 초는 id로 정한다.
	 * @param status null이면 전체
	 */
	@Query("""
			select new com.bookshelf.calendar.domain.userbook.ShelfRow(
			    ub.id, ub.status, ub.createdAt, b.source, b.yes24ItemId, b.id)
			from UserBook ub join ub.book b
			where ub.user.id = :userId and (:status is null or ub.status = :status)
			order by ub.createdAt desc, ub.id desc
			""")
	List<ShelfRow> findShelf(@Param("userId") Long userId, @Param("status") UserBookStatus status, Limit limit);

	/** 내 서재 항목 중 ids에 있는 것만 (#98 도서 정보 채우기). 남의 id·없는 id는 결과에 없다 */
	@Query("""
			select new com.bookshelf.calendar.domain.userbook.ShelfRow(
			    ub.id, ub.status, ub.createdAt, b.source, b.yes24ItemId, b.id)
			from UserBook ub join ub.book b
			where ub.user.id = :userId and ub.id in :ids
			""")
	List<ShelfRow> findShelfByIds(@Param("userId") Long userId, @Param("ids") Collection<Long> ids);

	/**
	 * 로그인 사용자의 서재 항목을 쓰기 잠금으로 읽는다. 서비스는 이것만 쓴다 (#35).
	 * 같은 항목의 상태 변경을 한 줄로 세워, 뒤 요청은 앞 요청의 커밋을 기다린 뒤 최신 상태를 보고 전이를 판단한다.
	 * 없는 id와 남의 id를 구분하지 않는다 (둘 다 empty → 404).
	 * <p>
	 * 먼저 락 없이 내 항목인지 확인하고, 내 것일 때만 FOR UPDATE를 건다. InnoDB(REPEATABLE READ)는 PK로 찾은 행을
	 * user_id 조건과 관계없이 트랜잭션 끝까지 잠그므로, 바로 FOR UPDATE를 하면 남의 id 요청이 404여도 주인의 행을 잠근다
	 * (#35 측정: 남의 트랜잭션이 열린 동안 주인 요청이 락 대기).
	 * <p>
	 * 확인과 잠금 사이에 행이 지워지면 잠금 조회가 empty → 404. user_id는 바뀌지 않으므로 그 사이 소유권이 바뀌지 않는다.
	 * 확인(일반 SELECT)이 이 트랜잭션의 스냅샷 시점을 정하지만, 호출하는 쪽은 모두 users 행 락을 먼저 잡아 같은 사용자의
	 * 쓰기가 이미 한 줄로 서 있으므로 이후 일반 SELECT가 놓치는 같은 사용자의 커밋은 없다.
	 */
	default Optional<UserBook> findOwnedForUpdate(Long id, Long userId) {
		if (!existsByIdAndUserId(id, userId)) {
			return Optional.empty();
		}
		return findByIdAndUserId(id, userId);
	}

	/**
	 * SELECT ... FOR UPDATE. 남의 id여도 그 행을 잠그므로 서비스에서 직접 부르지 말고 findOwnedForUpdate를 쓴다 (#35)
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	Optional<UserBook> findByIdAndUserId(Long id, Long userId);

	/**
	 * 로그인 사용자의 서재에 있는 그 책을 쓰기 잠금으로 읽는다 (빠른 등록, #37). users 행 락 다음에 부른다 (users → user_book).
	 * 행이 없으면 InnoDB(REPEATABLE READ)가 uk_user_book_user_id_book_id의 그 자리에 gap 락을 건다. 같은 사용자의 쓰기는 이미
	 * users 락에서 한 줄로 서 있어 이 gap 락끼리 순환하지 않는다.
	 */
	@Lock(LockModeType.PESSIMISTIC_WRITE)
	Optional<UserBook> findByUserIdAndBookId(Long userId, Long bookId);

	/** 로그인 사용자의 서재 항목인지 (락 없음, 삭제 미리보기용). 없는 id와 남의 id를 구분하지 않는다 */
	boolean existsByIdAndUserId(Long id, Long userId);

	/**
	 * 서재 항목 하나를 벌크 DELETE로 지운다 (#28). 회독·기록을 먼저 지운 뒤 부른다 (FK RESTRICT).
	 * 파생 메서드 deleteBy...는 엔티티를 읽어 한 건씩 remove하므로 쓰지 않는다.
	 * clearAutomatically: 앞에서 락으로 읽어 둔 UserBook 엔티티가 영속성 컨텍스트에 남지 않게 비운다
	 */
	@Modifying(flushAutomatically = true, clearAutomatically = true)
	@Query("delete from UserBook ub where ub.id = :id")
	int bulkDeleteById(@Param("id") Long id);

	/** 회원의 서재 항목을 모두 벌크 DELETE 한 문장으로 지운다 (회원 탈퇴, #124). 회독을 먼저 지운 뒤 부른다 */
	@Modifying(flushAutomatically = true)
	@Query("delete from UserBook ub where ub.user.id = :userId")
	int bulkDeleteByUserId(@Param("userId") Long userId);

}
