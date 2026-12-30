package com.bookshelf.calendar.domain.reading;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ReadingLogRepository extends JpaRepository<ReadingLog, Long> {

	/** 같은 회독·같은 날 기록이 있는지. uk(cycle_id, read_date) 인덱스만 읽는다 */
	boolean existsByCycleIdAndReadDate(Long cycleId, LocalDate readDate);

	/** 회독의 마지막 기록 날짜 (#94, 기록하면서 완독). 기록이 없으면 empty */
	@Query("select max(l.readDate) from ReadingLog l where l.cycle.id = :cycleId")
	Optional<LocalDate> findLastReadDate(@Param("cycleId") Long cycleId);

	/** 이 기록을 뺀 회독의 마지막 기록 날짜 (#159, 완독한 날의 기록을 옮길 때). 다른 기록이 없으면 empty */
	@Query("select max(l.readDate) from ReadingLog l where l.cycle.id = :cycleId and l.id <> :logId")
	Optional<LocalDate> findLastReadDateExcept(@Param("cycleId") Long cycleId, @Param("logId") Long logId);

	/**
	 * 로그인 사용자의 기록을 회독과 함께 읽는다 (응답의 cycleNo·userBookId용). 없는 id와 남의 id를 구분하지 않는다 (둘 다 empty → 404)
	 */
	@Query("""
			select l from ReadingLog l join fetch l.cycle
			where l.id = :id and l.user.id = :userId
			""")
	Optional<ReadingLog> findWithCycleByIdAndUserId(@Param("id") Long id, @Param("userId") Long userId);

	/** 로그인 사용자의 기록 하나를 지운다. 지운 행 수(0이면 없는 id·남의 id)를 돌려준다 */
	@Modifying
	@Query("delete from ReadingLog l where l.id = :id and l.user.id = :userId")
	int deleteByIdAndUserId(@Param("id") Long id, @Param("userId") Long userId);

	/**
	 * 월별 캘린더 (#29): 기간 안의 로그인 사용자 기록을 회독·서재 항목·책 식별자와 함께 DTO로 한 번에 읽는다.
	 * idx_reading_log_user_id_read_date (user_id, read_date) 범위 조건이라 책 수와 관계없이 SQL은 하나다.
	 * ub.user.id 조건은 비정규화 컬럼(reading_log.user_id)이 어긋나도 남의 서재 항목이 섞이지 않게 하는 방어선이다.
	 * 정렬: 날짜, 서재 항목, 회독 순 (같은 날 책등 순서가 날마다 같게)
	 */
	@Query("""
			select new com.bookshelf.calendar.domain.reading.CalendarLogRow(
			    l.id, l.readDate, l.startPage, l.endPage, l.memo, c.cycleNo, ub.id, b.id, b.source, b.yes24ItemId,
			    b.customTitle, b.customPageCount)
			from ReadingLog l join l.cycle c join c.userBook ub join ub.book b
			where l.user.id = :userId and ub.user.id = :userId
			  and l.readDate between :from and :to
			order by l.readDate, ub.id, c.cycleNo
			""")
	List<CalendarLogRow> findCalendarRows(@Param("userId") Long userId, @Param("from") LocalDate from,
			@Param("to") LocalDate to);

	/** 서재 항목의 모든 회독에 붙은 기록 수 (#28 삭제 미리보기) */
	@Query("select count(l) from ReadingLog l where l.cycle.userBook.id = :userBookId")
	long countByUserBookId(@Param("userBookId") Long userBookId);

	/**
	 * 여러 회독의 기록을 벌크 DELETE 한 문장으로 지운다 (#28). 기록 수와 관계없이 문장은 하나다.
	 * 회독 id 목록은 호출자가 서재 항목 락 아래에서 읽는다 (서브쿼리로 쓰면 reading_cycle 행에 공유락이 걸려 락 순서가 cycle → log가 된다)
	 */
	@Modifying(flushAutomatically = true)
	@Query("delete from ReadingLog l where l.cycle.id in :cycleIds")
	int bulkDeleteByCycleIdIn(@Param("cycleIds") Collection<Long> cycleIds);

	/** 회원의 하루 기록을 모두 벌크 DELETE 한 문장으로 지운다 (회원 탈퇴, #124) */
	@Modifying(flushAutomatically = true)
	@Query("delete from ReadingLog l where l.user.id = :userId")
	int bulkDeleteByUserId(@Param("userId") Long userId);

}
