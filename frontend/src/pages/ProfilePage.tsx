import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { errorMessage, isUnauthorized } from "../api/errorMessage";
import { meQueryOptions } from "../api/useMe";
import { useMyBooks } from "../api/useMyBooks";
import { useYearShelf } from "../api/useYearShelf";
import { Avatar } from "../components/Avatar";
import { BottomSheet } from "../components/BottomSheet";
import { LegalLinks } from "../components/LegalLinks";
import { LogoutButton } from "../components/LogoutButton";
import { AvatarForm } from "../components/profile/AvatarForm";
import { LoginLink } from "../components/LoginLink";
import { NicknameForm } from "../components/profile/NicknameForm";
import { ShelfThemeForm } from "../components/profile/ShelfThemeForm";
import { WithdrawForm } from "../components/profile/WithdrawForm";
import { todayKst } from "../shelf/date";
import { joinedText, libraryStats, yearStats, type ProfileStat } from "../shelf/profile";
import { avatarKind, shelfThemeName } from "../shelf/theme";
import styles from "./ProfilePage.module.css";

/**
 * 프로필 (/profile, #111): 내 정보(캐릭터·닉네임 변경) + 서재 디자인 + 독서 요약 숫자 + 계정.
 * 책 목록은 서재에 있으므로 여기서는 숫자만 보여 주고, 누르면 그 화면으로 보낸다.
 */
export function ProfilePage() {
  const me = useQuery(meQueryOptions);
  const [editing, setEditing] = useState(false);
  const [pickingAvatar, setPickingAvatar] = useState(false);
  const [pickingTheme, setPickingTheme] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);

  return (
    <main className={styles.page}>
      <h1 className={styles.srOnly}>프로필</h1>
      {me.error ? (
        <div className={styles.message} role="alert">
          {isUnauthorized(me.error) ? (
            <>
              <p>로그인하면 내 프로필을 볼 수 있습니다.</p>
              <LoginLink className={styles.loginButton}>
                로그인하기
              </LoginLink>
            </>
          ) : (
            <p>{errorMessage(me.error)}</p>
          )}
        </div>
      ) : me.isPending ? (
        <p className={styles.message} aria-live="polite">
          불러오는 중…
        </p>
      ) : (
        <>
          <section className={styles.card} aria-label="내 정보">
            <div className={styles.who}>
              <Avatar kind={avatarKind(me.data.avatar, todayKst())} size={76} />
              <div className={styles.whoText}>
                <p className={styles.nickname}>{me.data.nickname}</p>
                <p className={styles.joined}>{joinedText(me.data.joinedAt)}</p>
              </div>
            </div>
            <div className={styles.edits}>
              <button type="button" className={styles.edit} aria-haspopup="dialog" onClick={() => setPickingAvatar(true)}>
                캐릭터 바꾸기
              </button>
              <button type="button" className={styles.edit} aria-haspopup="dialog" onClick={() => setEditing(true)}>
                닉네임 바꾸기
              </button>
            </div>
          </section>

          <button type="button" className={styles.themeRow} aria-haspopup="dialog" onClick={() => setPickingTheme(true)}>
            <span>서재 디자인</span>
            <span className={styles.themeName}>{shelfThemeName(me.data.shelfTheme)}</span>
          </button>

          <ReadingSummary />

          <section aria-labelledby="account-heading">
            <h2 id="account-heading" className={styles.subheading}>
              계정
            </h2>
            <div className={styles.account}>
              <span>카카오로 로그인했습니다</span>
              <LogoutButton />
            </div>
            <button type="button" className={styles.withdraw} aria-haspopup="dialog" onClick={() => setWithdrawing(true)}>
              회원 탈퇴
            </button>
          </section>

          <div className={styles.legal}>
            <LegalLinks />
          </div>

          <BottomSheet open={editing} onClose={() => setEditing(false)} title="닉네임 바꾸기">
            <NicknameForm current={me.data.nickname} onDone={() => setEditing(false)} />
          </BottomSheet>
          <BottomSheet open={pickingAvatar} onClose={() => setPickingAvatar(false)} title="캐릭터 바꾸기">
            <AvatarForm current={me.data.avatar} />
          </BottomSheet>
          <BottomSheet open={pickingTheme} onClose={() => setPickingTheme(false)} title="서재 디자인">
            <ShelfThemeForm current={me.data.shelfTheme} onDone={() => setPickingTheme(false)} />
          </BottomSheet>
          <BottomSheet open={withdrawing} onClose={() => setWithdrawing(false)} title="회원 탈퇴">
            <WithdrawForm onCancel={() => setWithdrawing(false)} />
          </BottomSheet>
        </>
      )}
    </main>
  );
}

/** 독서 요약. 숫자만 쓰므로 도서 정보를 기다리지 않는 응답(deferInfo)을 받고, 올해 책장·서재와 캐시를 함께 쓴다 */
function ReadingSummary() {
  const [year] = useState(() => Number(todayKst().slice(0, 4)));
  const shelf = useYearShelf(year, { deferInfo: true });
  const books = useMyBooks(undefined, { deferInfo: true });
  const error = shelf.error ?? books.error;

  return (
    <section aria-labelledby="summary-heading">
      <h2 id="summary-heading" className={styles.subheading}>
        나의 독서
      </h2>
      {error ? (
        <p className={styles.message} role="alert">
          {errorMessage(error)}
        </p>
      ) : !shelf.data || !books.data ? (
        <p className={styles.message} aria-live="polite">
          불러오는 중…
        </p>
      ) : (
        <ul className={styles.stats}>
          {[...yearStats(shelf.data), ...libraryStats(books.data.items)].map((stat) => (
            <StatLink key={stat.label} stat={stat} />
          ))}
        </ul>
      )}
    </section>
  );
}

function StatLink({ stat }: { stat: ProfileStat }) {
  return (
    <li>
      <Link className={styles.stat} to={stat.to}>
        <span className={styles.statLabel}>{stat.label}</span>
        <span className={styles.statValue}>{stat.value}</span>
      </Link>
    </li>
  );
}
