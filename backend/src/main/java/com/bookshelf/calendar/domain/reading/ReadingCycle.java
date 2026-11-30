package com.bookshelf.calendar.domain.reading;

import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.userbook.UserBook;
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
import java.time.LocalDate;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * 회독. user는 연간 책장 조회용 비정규화 컬럼으로, 요청 값이 아니라 user_book의 소유자로 채운다.
 */
@Getter
@Entity
@Table(name = "reading_cycle")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ReadingCycle {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "user_book_id", nullable = false)
	private UserBook userBook;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "user_id", nullable = false)
	private Member user;

	@Column(name = "cycle_no", nullable = false)
	private Integer cycleNo;

	@Column(name = "started_at")
	private LocalDate startedAt;

	@Column(name = "finished_at")
	private LocalDate finishedAt;

	@Enumerated(EnumType.STRING)
	@Column(name = "finished_precision")
	private FinishedPrecision finishedPrecision;

	@Column(name = "current_page")
	private Integer currentPage;

	/** 사용자가 매긴 회독별 평점 (YES24 별점 아님) */
	@Column(name = "rating", columnDefinition = "tinyint")
	private Integer rating;

	public static ReadingCycle create(UserBook userBook, int cycleNo) {
		ReadingCycle cycle = new ReadingCycle();
		cycle.userBook = userBook;
		cycle.user = userBook.getUser();
		cycle.cycleNo = cycleNo;
		return cycle;
	}

}
