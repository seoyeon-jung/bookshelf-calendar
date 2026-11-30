package com.bookshelf.calendar.domain.reading;

import com.bookshelf.calendar.domain.member.Member;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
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
 * 하루 독서 기록. user는 월별 조회용 비정규화 컬럼으로, cycle의 소유자로 채운다.
 */
@Getter
@Entity
@Table(name = "reading_log")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ReadingLog {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "user_id", nullable = false)
	private Member user;

	@ManyToOne(fetch = FetchType.LAZY, optional = false)
	@JoinColumn(name = "cycle_id", nullable = false)
	private ReadingCycle cycle;

	@Column(name = "read_date", nullable = false)
	private LocalDate readDate;

	@Column(name = "start_page")
	private Integer startPage;

	@Column(name = "end_page")
	private Integer endPage;

	@Column(name = "memo", columnDefinition = "text")
	private String memo;

	public static ReadingLog create(ReadingCycle cycle, LocalDate readDate) {
		ReadingLog log = new ReadingLog();
		log.cycle = cycle;
		log.user = cycle.getUser();
		log.readDate = readDate;
		return log;
	}

}
