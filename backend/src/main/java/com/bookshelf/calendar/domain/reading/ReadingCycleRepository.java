package com.bookshelf.calendar.domain.reading;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ReadingCycleRepository extends JpaRepository<ReadingCycle, Long> {

	/** 현재 회독 = cycle_no가 가장 큰 회독. uk(user_book_id, cycle_no) 인덱스를 거꾸로 읽는다 */
	Optional<ReadingCycle> findTopByUserBookIdOrderByCycleNoDesc(Long userBookId);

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

}
