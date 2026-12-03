package com.bookshelf.calendar.domain.reading;

import java.time.LocalDate;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ReadingLogRepository extends JpaRepository<ReadingLog, Long> {

	/** 같은 회독·같은 날 기록이 있는지. uk(cycle_id, read_date) 인덱스만 읽는다 */
	boolean existsByCycleIdAndReadDate(Long cycleId, LocalDate readDate);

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

}
