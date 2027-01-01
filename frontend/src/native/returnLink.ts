/** 앱 ID. android/app/build.gradle의 applicationId와 같아야 한다 */
export const APP_ID = "app.doksoing";

/**
 * App Link가 바로 열리지 않았을 때 누르는 "앱으로 돌아가기" 주소 (#174).
 * 안드로이드 intent 주소에 앱 ID를 적어서, 같은 주소를 여는 다른 앱이 코드를 가로채지 못한다.
 */
export function appReturnLink(location: { protocol: string; host: string; pathname: string }, params: URLSearchParams): string {
  const code = params.get("code");
  const query = code ? `code=${encodeURIComponent(code)}` : "error=login";
  const scheme = location.protocol.replace(":", "");
  return `intent://${location.host}${location.pathname}?${query}#Intent;scheme=${scheme};package=${APP_ID};end`;
}
