package com.bookshelf.calendar.domain.book;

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
 * 서재에 담긴 책의 식별자. YES24 상품 정보(제목, 저자, 가격, 별점, 소개, 이미지 등)는 저장하지 않는다.
 * source별 필수 규칙 검증은 서비스 계층에서 한다.
 */
@Getter
@Entity
@Table(name = "book")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Book extends BaseTimeEntity {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Enumerated(EnumType.STRING)
	@Column(name = "source", nullable = false)
	private BookSource source;

	@Column(name = "isbn13", columnDefinition = "char(13)")
	private String isbn13;

	@Column(name = "yes24_item_id")
	private Long yes24ItemId;

	/** CUSTOM 책 등록자. 사용 시 owner 검증 */
	@ManyToOne(fetch = FetchType.LAZY)
	@JoinColumn(name = "owner_user_id")
	private Member owner;

	@Column(name = "custom_title")
	private String customTitle;

	@Column(name = "custom_author")
	private String customAuthor;

	@Column(name = "custom_page_count")
	private Integer customPageCount;

	/** #RRGGBB */
	@Column(name = "custom_spine_color", columnDefinition = "char(7)")
	private String customSpineColor;

	public static Book ofYes24(String isbn13, Long yes24ItemId) {
		Book book = new Book();
		book.source = BookSource.YES24;
		book.isbn13 = isbn13;
		book.yes24ItemId = yes24ItemId;
		return book;
	}

	public static Book ofCustom(Member owner, String title, String author, Integer pageCount, String spineColor) {
		Book book = new Book();
		book.source = BookSource.CUSTOM;
		book.owner = owner;
		book.customTitle = title;
		book.customAuthor = author;
		book.customPageCount = pageCount;
		book.customSpineColor = spineColor;
		return book;
	}

}
