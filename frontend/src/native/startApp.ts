import { SecureStorage } from "@aparajita/capacitor-secure-storage";
import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { createAppLogin } from "./appLogin";
import { connectApp } from "./connection";

/** 앱에서만 부른다 (main.tsx). Capacitor 플러그인을 쓰는 곳은 이 파일뿐이다 */
export async function startApp(base: string): Promise<void> {
  const login = createAppLogin({
    base,
    store: {
      get: (key) => SecureStorage.getItem(key),
      set: (key, value) => SecureStorage.setItem(key, value),
      remove: (key) => SecureStorage.removeItem(key),
    },
    openBrowser: (url) => Browser.open({ url }),
    closeBrowser: () => Browser.close(),
    goTo: (path) => window.location.replace(path),
  });
  connectApp(login);
  // 저장소를 읽지 못하면(키 손상 등) 로그인하지 않은 상태로 시작한다
  await login.load().catch(() => undefined);
  // 앱이 꺼졌다가 주소로 켜진 경우에도 이 이벤트로 온다 (플러그인이 듣는 쪽이 생길 때까지 보관)
  await App.addListener("appUrlOpen", ({ url }) => void login.handleReturn(url));
}
