import { ContactEmail, LegalPage } from "../components/LegalPage";

/** 계정 삭제 안내 (/delete-account, #126). 구글 플레이가 요구하는 "앱 밖에서 계정 삭제를 요청하는 웹 주소"로 낸다 */
export function DeleteAccountPage() {
  return (
    <LegalPage title="계정 삭제 안내">
      <p>독서잉 계정과 기록은 아래 방법으로 지울 수 있습니다.</p>

      <h2>직접 지우기</h2>
      <ol>
        <li>독서잉에 로그인합니다.</li>
        <li>프로필 아래쪽의 "회원 탈퇴"를 누릅니다.</li>
        <li>확인란에 체크하고 "탈퇴하기"를 누르면 바로 지워집니다.</li>
      </ol>

      <h2>로그인할 수 없을 때</h2>
      <p>아래 이메일로 독서잉 닉네임과 가입한 날짜를 보내 주세요. 본인인지 확인한 뒤 7일 안에 지우고 답장드립니다.</p>
      <p>
        이메일: <ContactEmail />
      </p>

      <h2>지워지는 것</h2>
      <ul>
        <li>닉네임, 카카오 회원번호, 가입한 날짜</li>
        <li>서재, 완독 기록, 하루 기록과 메모</li>
      </ul>

      <h2>남는 것</h2>
      <p>여러 사람이 함께 쓰는 책 번호(ISBN, 예스24 상품번호)만 남습니다. 누가 읽었는지는 알 수 없습니다.</p>
    </LegalPage>
  );
}
