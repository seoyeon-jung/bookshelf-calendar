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
import org.hibernate.annotations.DynamicUpdate;

/**
 * 회독. user는 연간 책장 조회용 비정규화 컬럼으로, 요청 값이 아니라 user_book의 소유자로 채운다.
 * <p>
 * {@code @DynamicUpdate}: 바뀐 컬럼만 UPDATE한다. 기본(모든 컬럼 UPDATE)이면 완독(finish)이 트랜잭션 앞에서 읽은 옛
 * current_page를 그대로 다시 써서, 그 사이 기록 수정(PATCH)이 원자적 UPDATE로 올린 쪽수를 덮어쓴다 (#27에서 재현).
 */
@Getter
@Entity
@DynamicUpdate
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

	/** 읽기 시작한 회독 (READING이 될 때) */
	public static ReadingCycle start(UserBook userBook, int cycleNo, LocalDate startedAt) {
		ReadingCycle cycle = create(userBook, cycleNo);
		cycle.startedAt = startedAt;
		return cycle;
	}

	/**
	 * 이미 끝난 회독 (빠른 등록, #37). 언제 시작했는지 모르므로 started_at은 비워 둔다.
	 */
	public static ReadingCycle finished(UserBook userBook, int cycleNo, FinishedOn finishedOn) {
		ReadingCycle cycle = create(userBook, cycleNo);
		cycle.finishedAt = finishedOn.date();
		cycle.finishedPrecision = finishedOn.precision();
		return cycle;
	}

	/** 그날 완독 (READING → DONE). 날짜까지 아는 완독이라 DAY */
	public void finish(LocalDate finishedAt) {
		this.finishedAt = finishedAt;
		this.finishedPrecision = FinishedPrecision.DAY;
	}

	/** 완독 시점. 아직 끝나지 않았으면 null */
	public FinishedOn getFinishedOn() {
		if (finishedAt == null) {
			return null;
		}
		// 완독일은 있는데 정밀도가 없는 행은 정상 데이터에서는 오지 않는다. 예전처럼 DAY로 본다
		return new FinishedOn(finishedAt, (finishedPrecision == null) ? FinishedPrecision.DAY : finishedPrecision);
	}

	/**
	 * 끝난 회독의 완독 시점을 고친다 (#159). 시작일이 완독 시점보다 늦어지면 시작일도 앞당긴다.
	 * 시작일을 모르는 회독(빠른 등록)은 모르는 채로 둔다. 날짜 규칙(미래, 마지막 기록, 앞뒤 회독)은 서비스가 먼저 확인한다
	 */
	public void changeFinishedOn(FinishedOn finishedOn) {
		this.finishedAt = finishedOn.date();
		this.finishedPrecision = finishedOn.precision();
		if (startedAt != null && startedAt.isAfter(finishedOn.latest())) {
			this.startedAt = finishedOn.latest();
		}
	}

}
