package com.bookshelf.calendar.domain.userbook;

import org.springframework.data.jpa.repository.JpaRepository;

public interface UserBookRepository extends JpaRepository<UserBook, Long> {

	boolean existsByUserIdAndBookId(Long userId, Long bookId);

}
