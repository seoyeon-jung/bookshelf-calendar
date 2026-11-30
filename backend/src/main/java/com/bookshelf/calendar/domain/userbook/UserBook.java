package com.bookshelf.calendar.domain.userbook;

import com.bookshelf.calendar.domain.book.Book;
import com.bookshelf.calendar.domain.common.BaseTimeEntity;
import com.bookshelf.calendar.domain.member.Member;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * 사용자 서재의 책. 삭제는 하드 삭제이며 cascade 없이 reading_log -> reading_cycle -> user_book 순서로 벌크 삭제한다.
 */
@Getter
@Entity
@Table(name = "user_book")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class UserBook extends BaseTimeEntity {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "user_id", nullable = false)
	private Member user;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "book_id", nullable = false)
	private Book book;

	@Enumerated(EnumType.STRING)
	@Column(name = "status", nullable = false)
	private UserBookStatus status;

	public static UserBook create(Member user, Book book, UserBookStatus status) {
		UserBook userBook = new UserBook();
		userBook.user = user;
		userBook.book = book;
		userBook.status = status;
		return userBook;
	}

}
