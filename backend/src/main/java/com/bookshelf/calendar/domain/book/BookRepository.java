package com.bookshelf.calendar.domain.book;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BookRepository extends JpaRepository<Book, Long> {

	Optional<Book> findByYes24ItemId(Long yes24ItemId);

	/** YES24 담기용. source = YES24만 찾아 남의 CUSTOM 책에 연결되지 않게 한다 (#34, DB CHECK와 이중 방어) */
	Optional<Book> findBySourceAndYes24ItemId(BookSource source, Long yes24ItemId);

}
