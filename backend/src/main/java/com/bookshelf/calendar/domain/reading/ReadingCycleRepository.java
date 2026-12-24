package com.bookshelf.calendar.domain.reading;

import com.bookshelf.calendar.domain.userbook.UserBookStatus;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ReadingCycleRepository extends JpaRepository<ReadingCycle, Long> {

	/** 현재 회독 = cycle_no가 가장 큰 회독. uk(user_book_id, cycle_no) 인덱스를 거꾸로 읽는다 */
	Optional<ReadingCycle> findTopByUserBookIdOrderByCycleNoDesc(Long userBookId);

	Optional<ReadingCycle> findByUserBookIdAndCycleNo(Long userBookId, int cycleNo);

	/**
	 * current_page를 더 클 때만 올린다. 읽고 비교하고 쓰는 대신 UPDATE 한 문장으로 해서, 서재 항목 락을 잡지 않는 기록 수정(PATCH)과
	 * 동시에 와도 큰 값이 남는다 (엔티티로 읽어 비교하면 옛 스냅샷 값과 비교해 상대가 올린 값을 덮어쓸 수 있다).
	 * flushAutomatically: 같은 트랜잭션의 미반영 변경을 먼저 내보낸다. 영속성 컨텍스트의 회독 엔티티는 갱신되지 않는다
	 */
	@Modifying(flushAutomatically = true)
	@Query("""
			update ReadingCycle rc set rc.currentPage = :page
			where rc.id = :id and (rc.currentPage is null or rc.currentPage < :page)
			""")
	int raiseCurrentPage(@Param("id") Long id, @Param("page") int page);

	/** started_at을 더 이를 때만(또는 없을 때) 그 날로 앞당긴다. 조건이 맞지 않아도 행은 잠긴다 (REPEATABLE READ) */
	@Modifying(flushAutomatically = true)
	@Query("""
			update ReadingCycle rc set rc.startedAt = :date
			where rc.id = :id and (rc.startedAt is null or rc.startedAt > :date)
			""")
	int pullStartedAt(@Param("id") Long id, @Param("date") LocalDate date);

	/**
	 * 여러 서재 항목의 현재 회독을 한 번에 (목록 N+1 방지). 회독이 없는 항목(WISH)은 결과에 없다.
	 */
	@Query("""
			select new com.bookshelf.calendar.domain.reading.CurrentCycle(
			    rc.userBook.id, rc.cycleNo, rc.startedAt, rc.finishedAt, rc.finishedPrecision)
			from ReadingCycle rc
			where rc.userBook.id in :userBookIds
			  and rc.cycleNo = (select max(rc2.cycleNo) from ReadingCycle rc2 where rc2.userBook = rc.userBook)
			""")
	List<CurrentCycle> findCurrentCycles(@Param("userBookIds") Collection<Long> userBookIds);

	/**
	 * 연간 책장 (#41): 기간 안에 끝난 로그인 사용자의 회독을 서재 항목·책 식별자와 함께 DTO로 한 번에 읽는다.
	 * idx_reading_cycle_user_id_finished_at (user_id, finished_at) 범위 조건이라 책 수와 관계없이 SQL은 하나다.
	 * 완독일이 없는 회독(읽는 중·쉬는 중)은 범위 조건에서 빠진다. MONTH 완독은 그 달 1일로 저장돼 있어 같은 범위로 잡힌다.
	 * ub.user.id 조건은 비정규화 컬럼(reading_cycle.user_id)이 어긋나도 남의 서재 항목이 섞이지 않게 하는 방어선이다.
	 */
	@Query("""
			select new com.bookshelf.calendar.domain.reading.YearShelfRow(
			    c.finishedAt, c.finishedPrecision, c.cycleNo, ub.id, b.id, b.source, b.yes24ItemId,
			    b.customTitle, b.customPageCount)
			from ReadingCycle c join c.userBook ub join ub.book b
			where c.user.id = :userId and ub.user.id = :userId
			  and c.finishedAt between :from and :to
			order by c.finishedAt, ub.id, c.cycleNo
			""")
	List<YearShelfRow> findYearShelfRows(@Param("userId") Long userId, @Param("from") LocalDate from,
			@Param("to") LocalDate to);

	/**
	 * 연간 책장의 지금 읽는 책 (#41): 상태가 status인 로그인 사용자 서재 항목의 현재 회독(cycle_no 최대). userBookId 오름차순.
	 * READING은 최대 10권이라 결과도 그만큼이다.
	 */
	@Query("""
			select new com.bookshelf.calendar.domain.reading.YearShelfRow(
			    c.finishedAt, c.finishedPrecision, c.cycleNo, ub.id, b.id, b.source, b.yes24ItemId,
			    b.customTitle, b.customPageCount)
			from ReadingCycle c join c.userBook ub join ub.book b
			where ub.user.id = :userId and c.user.id = :userId and ub.status = :status
			  and c.cycleNo = (select max(c2.cycleNo) from ReadingCycle c2 where c2.userBook = ub)
			order by ub.id
			""")
	List<YearShelfRow> findCurrentCycleRows(@Param("userId") Long userId, @Param("status") UserBookStatus status);

	/** 서재 항목의 회독 id 목록 (#28 삭제). 일반 읽기라 락을 걸지 않는다 */
	@Query("select rc.id from ReadingCycle rc where rc.userBook.id = :userBookId")
	List<Long> findIdsByUserBookId(@Param("userBookId") Long userBookId);

	/** 서재 항목의 회독 수 (#28 삭제 미리보기) */
	long countByUserBookId(Long userBookId);

	/** 서재 항목의 회독을 벌크 DELETE 한 문장으로 지운다 (#28). 기록을 먼저 지운 뒤 부른다 (FK RESTRICT) */
	@Modifying(flushAutomatically = true)
	@Query("delete from ReadingCycle rc where rc.userBook.id = :userBookId")
	int bulkDeleteByUserBookId(@Param("userBookId") Long userBookId);

	/** 회원의 회독을 모두 벌크 DELETE 한 문장으로 지운다 (회원 탈퇴, #124). 기록을 먼저 지운 뒤 부른다 */
	@Modifying(flushAutomatically = true)
	@Query("delete from ReadingCycle rc where rc.user.id = :userId")
	int bulkDeleteByUserId(@Param("userId") Long userId);

}
