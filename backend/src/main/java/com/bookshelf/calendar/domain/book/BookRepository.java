package com.bookshelf.calendar.domain.book;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface BookRepository extends JpaRepository<Book, Long> {

	Optional<Book> findByYes24ItemId(Long yes24ItemId);

}
