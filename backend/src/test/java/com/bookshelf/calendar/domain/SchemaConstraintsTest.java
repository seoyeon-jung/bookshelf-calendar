package com.bookshelf.calendar.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.bookshelf.calendar.TestcontainersConfiguration;
import com.bookshelf.calendar.config.JpaAuditingConfig;
import com.bookshelf.calendar.domain.book.Book;
import com.bookshelf.calendar.domain.reading.ReadingCycle;
import com.bookshelf.calendar.domain.reading.ReadingLog;
import com.bookshelf.calendar.domain.member.Member;
import com.bookshelf.calendar.domain.userbook.UserBook;
import com.bookshelf.calendar.domain.userbook.UserBookStatus;
import jakarta.persistence.CascadeType;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OneToOne;
import jakarta.persistence.PersistenceException;
import jakarta.persistence.metamodel.EntityType;
import java.lang.reflect.Field;
import java.sql.SQLIntegrityConstraintViolationException;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Flyway V1 스키마의 제약조건이 실제 MySQL 8.4에서 동작하는지 검증한다.
 * ddl-auto=validate 이므로 컨텍스트가 뜨는 것 자체가 엔티티-스키마 일치 검증이다.
 */
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({TestcontainersConfiguration.class, JpaAuditingConfig.class})
class SchemaConstraintsTest {

	@Autowired
	TestEntityManager em;

	@Autowired
	JdbcTemplate jdbcTemplate;

	private Member user(String oauthId) {
		return em.persist(Member.create("닉네임", "KAKAO", oauthId));
	}

	private Book yes24Book(String isbn13, long itemId) {
		return em.persist(Book.ofYes24(isbn13, itemId));
	}

	private void assertUniqueViolation(Runnable action, String constraintName) {
		assertThatThrownBy(() -> {
			action.run();
			em.flush();
		})
			.isInstanceOf(PersistenceException.class)
			.hasRootCauseInstanceOf(SQLIntegrityConstraintViolationException.class)
			.hasStackTraceContaining(constraintName);
	}

	@Nested
	class UNIQUE_제약 {

		@Test
		void users_같은_oauth_provider와_oauth_id는_저장_실패() {
			user("1234");
			assertUniqueViolation(() -> user("1234"), "uk_users_oauth_provider_oauth_id");
		}

		@Test
		void book_같은_isbn13은_저장_실패() {
			yes24Book("9788936434120", 1L);
			assertUniqueViolation(() -> yes24Book("9788936434120", 2L), "uk_book_isbn13");
		}

		@Test
		void book_같은_yes24_item_id는_저장_실패() {
			yes24Book("9788936434120", 1L);
			assertUniqueViolation(() -> yes24Book("9788936434137", 1L), "uk_book_yes24_item_id");
		}

		@Test
		void user_book_같은_user와_book은_저장_실패() {
			Member u = user("1");
			Book b = yes24Book("9788936434120", 1L);
			em.persist(UserBook.create(u, b, UserBookStatus.READING));
			assertUniqueViolation(() -> em.persist(UserBook.create(u, b, UserBookStatus.WISH)),
				"uk_user_book_user_id_book_id");
		}

		@Test
		void reading_cycle_같은_user_book과_cycle_no는_저장_실패() {
			UserBook ub = em.persist(UserBook.create(user("1"), yes24Book("9788936434120", 1L), UserBookStatus.READING));
			em.persist(ReadingCycle.create(ub, 1));
			assertUniqueViolation(() -> em.persist(ReadingCycle.create(ub, 1)),
				"uk_reading_cycle_user_book_id_cycle_no");
		}

		@Test
		void reading_log_같은_cycle과_read_date는_저장_실패() {
			UserBook ub = em.persist(UserBook.create(user("1"), yes24Book("9788936434120", 1L), UserBookStatus.READING));
			ReadingCycle cycle = em.persist(ReadingCycle.create(ub, 1));
			LocalDate day = LocalDate.of(2026, 11, 30);
			em.persist(ReadingLog.create(cycle, day));
			assertUniqueViolation(() -> em.persist(ReadingLog.create(cycle, day)),
				"uk_reading_log_cycle_id_read_date");
		}
	}

	@Test
	void isbn13과_yes24_item_id가_NULL인_CUSTOM_책은_여러_권_저장된다() {
		Member owner = user("1");
		em.persist(Book.ofCustom(owner, "직접 입력한 책 1", "저자", 100, "#AABBCC"));
		em.persist(Book.ofCustom(owner, "직접 입력한 책 2", null, null, null));
		em.flush();

		Integer count = jdbcTemplate.queryForObject(
			"SELECT COUNT(*) FROM book WHERE source = 'CUSTOM' AND isbn13 IS NULL AND yes24_item_id IS NULL",
			Integer.class);
		assertThat(count).isEqualTo(2);
	}

	@Test
	void CUSTOM_책에_yes24_item_id를_넣으면_CHECK_제약으로_저장_실패() {
		Member owner = user("1");
		em.flush();

		assertThatThrownBy(() -> jdbcTemplate.update("""
			INSERT INTO book (source, yes24_item_id, owner_user_id, custom_title, created_at)
			VALUES ('CUSTOM', 1, ?, '직접 입력한 책', NOW())
			""", owner.getId()))
			.hasStackTraceContaining("chk_book_custom_no_yes24_item_id");

		Integer count = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM book", Integer.class);
		assertThat(count).isZero();
	}

	@Test
	void CUSTOM_책을_itemId_있는_상태로_바꾸는_UPDATE도_CHECK_제약으로_실패() {
		Book custom = em.persist(Book.ofCustom(user("1"), "직접 입력한 책", null, null, null));
		em.flush();

		assertThatThrownBy(() -> jdbcTemplate.update("UPDATE book SET yes24_item_id = 1 WHERE id = ?", custom.getId()))
			.hasStackTraceContaining("chk_book_custom_no_yes24_item_id");
	}

	@ParameterizedTest
	@CsvSource({
		"user_book, idx_user_book_user_id_status, user_id|status",
		"reading_cycle, idx_reading_cycle_user_id_finished_at, user_id|finished_at",
		"reading_log, idx_reading_log_user_id_read_date, user_id|read_date",
	})
	void information_schema에_INDEX가_컬럼_순서대로_생성되어_있다(String table, String index, String columns) {
		List<String> actual = jdbcTemplate.queryForList("""
			SELECT COLUMN_NAME FROM information_schema.STATISTICS
			WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? AND NON_UNIQUE = 1
			ORDER BY SEQ_IN_INDEX
			""", String.class, table, index);

		assertThat(actual).containsExactly(columns.split("\\|"));
	}

	@Test
	void reading_cycle이_있는_user_book은_삭제가_FK로_실패한다() {
		UserBook ub = em.persist(UserBook.create(user("1"), yes24Book("9788936434120", 1L), UserBookStatus.DONE));
		em.persist(ReadingCycle.create(ub, 1));
		em.flush();
		Long userBookId = ub.getId();

		assertThatThrownBy(() -> em.getEntityManager()
			.createQuery("DELETE FROM UserBook ub WHERE ub.id = :id")
			.setParameter("id", userBookId)
			.executeUpdate())
			.isInstanceOf(PersistenceException.class)
			.hasRootCauseInstanceOf(SQLIntegrityConstraintViolationException.class)
			.hasStackTraceContaining("fk_reading_cycle_user_book");

		Integer cycles = jdbcTemplate.queryForObject(
			"SELECT COUNT(*) FROM reading_cycle WHERE user_book_id = ?", Integer.class, userBookId);
		assertThat(cycles).isEqualTo(1);
	}

	@Test
	void 연관관계에_cascade와_컬렉션_매핑이_없다() {
		for (EntityType<?> entity : em.getEntityManager().getMetamodel().getEntities()) {
			for (Field field : allFields(entity.getJavaType())) {
				assertThat(field.isAnnotationPresent(OneToMany.class))
					.as("%s.%s 에 @OneToMany 금지", entity.getName(), field.getName()).isFalse();
				assertThat(field.isAnnotationPresent(OneToOne.class))
					.as("%s.%s 에 @OneToOne 금지", entity.getName(), field.getName()).isFalse();
				ManyToOne manyToOne = field.getAnnotation(ManyToOne.class);
				if (manyToOne != null) {
					assertThat(manyToOne.cascade())
						.as("%s.%s 에 cascade 금지", entity.getName(), field.getName())
						.isEqualTo(new CascadeType[0]);
				}
			}
		}
	}

	private static List<Field> allFields(Class<?> type) {
		List<Field> fields = new java.util.ArrayList<>();
		for (Class<?> c = type; c != null && c != Object.class; c = c.getSuperclass()) {
			fields.addAll(Arrays.asList(c.getDeclaredFields()));
		}
		return fields;
	}

	@ParameterizedTest
	@CsvSource({
		"users, shelf_visibility, 'enum(''PRIVATE'',''LINK'',''PUBLIC'')'",
		"book, source, 'enum(''YES24'',''CUSTOM'')'",
		"user_book, status, 'enum(''READING'',''PAUSED'',''DONE'',''WISH'')'",
		"reading_cycle, finished_precision, 'enum(''DAY'',''MONTH'',''YEAR'')'",
	})
	void enum_컬럼은_MySQL_네이티브_ENUM이다(String table, String column, String columnType) {
		String actual = jdbcTemplate.queryForObject("""
			SELECT COLUMN_TYPE FROM information_schema.COLUMNS
			WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?
			""", String.class, table, column);

		assertThat(actual).isEqualTo(columnType);
	}

	@Test
	void JPA_Auditing으로_created_at이_채워져_저장된다() {
		Member u = user("1");
		Book b = yes24Book("9788936434120", 1L);
		UserBook ub = em.persist(UserBook.create(u, b, UserBookStatus.WISH));
		em.flush();

		assertThat(u.getCreatedAt()).isNotNull();
		assertThat(b.getCreatedAt()).isNotNull();
		assertThat(ub.getCreatedAt()).isNotNull();
		for (String table : List.of("users", "book", "user_book")) {
			Integer nulls = jdbcTemplate.queryForObject(
				"SELECT COUNT(*) FROM " + table + " WHERE created_at IS NULL", Integer.class);
			Integer rows = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM " + table, Integer.class);
			assertThat(rows).as(table).isEqualTo(1);
			assertThat(nulls).as(table).isZero();
		}
	}

	@Test
	void 새_사용자의_shelf_visibility_기본값은_PRIVATE이다() {
		Member u = user("1");
		em.flush();
		String visibility = jdbcTemplate.queryForObject(
			"SELECT shelf_visibility FROM users WHERE id = ?", String.class, u.getId());
		assertThat(visibility).isEqualTo("PRIVATE");
	}

}
