package com.bookshelf.calendar.domain.book;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface BookRepository extends JpaRepository<Book, Long> {

	/** source 조건이 없어 CUSTOM 행도 찾는다. 담기·빠른 등록 경로에 쓰지 말 것 (#34, findBySourceAndYes24ItemId 사용) */
	Optional<Book> findByYes24ItemId(Long yes24ItemId);

	/** YES24 담기용. source = YES24만 찾아 남의 CUSTOM 책에 연결되지 않게 한다 (#34, DB CHECK와 이중 방어) */
	Optional<Book> findBySourceAndYes24ItemId(BookSource source, Long yes24ItemId);

	/**
	 * 회원이 직접 등록한 책(CUSTOM)을 지운다 (회원 탈퇴, #124). YES24 책은 owner가 없고 여럿이 함께 쓰므로 대상이 아니다.
	 * 서재 항목을 먼저 지운 뒤 부른다
	 */
	@Modifying(flushAutomatically = true)
	@Query("delete from Book b where b.owner.id = :ownerId and b.source = com.bookshelf.calendar.domain.book.BookSource.CUSTOM")
	int bulkDeleteCustomByOwnerId(@Param("ownerId") Long ownerId);

}
