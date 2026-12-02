package com.bookshelf.calendar.domain.userbook;

import java.util.List;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserBookRepository extends JpaRepository<UserBook, Long> {

	boolean existsByUserIdAndBookId(Long userId, Long bookId);

	/**
	 * 내 서재 목록 (user_book + book 식별자만 DTO로). 최근 담은 순, created_at은 초 단위라 같은 초는 id로 정한다.
	 * @param status null이면 전체
	 */
	@Query("""
			select new com.bookshelf.calendar.domain.userbook.ShelfRow(
			    ub.id, ub.status, ub.createdAt, b.source, b.yes24ItemId)
			from UserBook ub join ub.book b
			where ub.user.id = :userId and (:status is null or ub.status = :status)
			order by ub.createdAt desc, ub.id desc
			""")
	List<ShelfRow> findShelf(@Param("userId") Long userId, @Param("status") UserBookStatus status, Limit limit);

}
