package com.bookshelf.calendar.domain.userbook;

import com.bookshelf.calendar.common.error.BusinessException;
import com.bookshelf.calendar.common.error.ErrorCode;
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

	/**
	 * 상태 전이. 허용 여부는 {@link UserBookStatus#canTransitionTo}의 전이표로 정한다.
	 * 회독 생성·완독일 기록 같은 부수효과는 서비스가 맡는다 (이 엔티티는 회독 컬렉션을 갖지 않는다).
	 * @throws BusinessException INVALID_STATUS_TRANSITION
	 */
	public void changeStatus(UserBookStatus target) {
		if (!status.canTransitionTo(target)) {
			throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
		}
		this.status = target;
	}

	/**
	 * 재독 (#20): DONE → READING. 전이표에는 넣지 않고 이 메서드로만 허용한다 (PATCH로 상태를 바꾸다 실수로 회독이 생기지 않게).
	 * 새 회독 생성과 10권 제한은 서비스가 맡는다.
	 * @throws BusinessException INVALID_STATUS_TRANSITION (DONE이 아님)
	 */
	public void reread() {
		if (status != UserBookStatus.DONE) {
			throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
		}
		this.status = UserBookStatus.READING;
	}

	/**
	 * 기록하면서 완독 (#94): READING·PAUSED → DONE. PAUSED → DONE은 전이표에 없지만, 그날 읽은 기록이 같은 트랜잭션에서
	 * 함께 저장되므로(실제로 다 읽었다는 근거) 이 메서드로만 허용한다. PATCH로 PAUSED → DONE을 보내면 계속 409.
	 * 회독 완독일 기록은 서비스가 맡는다.
	 * @throws BusinessException INVALID_STATUS_TRANSITION (READING·PAUSED가 아님)
	 */
	public void finishWithLog() {
		if (status != UserBookStatus.READING && status != UserBookStatus.PAUSED) {
			throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
		}
		this.status = UserBookStatus.DONE;
	}

	/**
	 * 빠른 등록 (#37): WISH → DONE. 완독 회독이 함께 생겨야 하므로 전이표에는 넣지 않고 이 메서드로만 허용한다
	 * (PATCH로 WISH → DONE을 보내면 회독 없는 DONE이 생기므로 계속 409). 회독 생성은 서비스가 맡는다.
	 * @throws BusinessException INVALID_STATUS_TRANSITION (WISH가 아님)
	 */
	public void completeFromWish() {
		if (status != UserBookStatus.WISH) {
			throw new BusinessException(ErrorCode.INVALID_STATUS_TRANSITION);
		}
		this.status = UserBookStatus.DONE;
	}

}
