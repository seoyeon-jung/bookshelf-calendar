package com.bookshelf.calendar.domain.member;

import com.bookshelf.calendar.domain.common.BaseTimeEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@Entity
@Table(name = "users")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Member extends BaseTimeEntity {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Column(name = "nickname", nullable = false, length = 50)
	private String nickname;

	@Column(name = "oauth_provider", nullable = false, length = 20)
	private String oauthProvider;

	@Column(name = "oauth_id", nullable = false, length = 100)
	private String oauthId;

	@Enumerated(EnumType.STRING)
	@Column(name = "shelf_visibility", nullable = false)
	private ShelfVisibility shelfVisibility;

	public static Member create(String nickname, String oauthProvider, String oauthId) {
		Member member = new Member();
		member.nickname = nickname;
		member.oauthProvider = oauthProvider;
		member.oauthId = oauthId;
		member.shelfVisibility = ShelfVisibility.PRIVATE;
		return member;
	}

	public void changeNickname(String nickname) {
		this.nickname = nickname;
	}

}
