package app.doksoing;

import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Map;

/**
 * 예스24 표지·책등을 휴대폰에 파일로 남기지 않는다 (#174).
 * WebView가 직접 받으면 디스크 캐시에 쓰므로, 앱이 원본 그대로 받아 메모리로만 넘긴다.
 * 실패해도 WebView에 다시 맡기지 않는다. 화면은 이미지 오류로 보고 대체 표시를 한다.
 */
class CoverWebViewClient extends BridgeWebViewClient {

    private static final int TIMEOUT_MS = 10_000;

    CoverWebViewClient(Bridge bridge) {
        super(bridge);
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        if (!request.isForMainFrame() && isYes24(request.getUrl())) {
            // 형식은 WebView가 이미지 내용을 보고 정한다
            return new WebResourceResponse("image/jpeg", null, new CoverStream(request));
        }
        return super.shouldInterceptRequest(view, request);
    }

    private static boolean isYes24(Uri url) {
        String host = url.getHost();
        return "https".equals(url.getScheme()) && host != null && (host.equals("yes24.com") || host.endsWith(".yes24.com"));
    }

    /** 읽기 시작할 때 연결한다. 가로채는 자리에서 기다리면 다른 표지까지 늦어진다. */
    private static class CoverStream extends InputStream {

        private final String url;
        private final Map<String, String> headers;
        private HttpURLConnection connection;
        private InputStream body;

        CoverStream(WebResourceRequest request) {
            url = request.getUrl().toString();
            headers = request.getRequestHeaders();
        }

        private InputStream body() throws IOException {
            if (body == null) {
                connection = (HttpURLConnection) new URL(url).openConnection();
                connection.setUseCaches(false);
                connection.setConnectTimeout(TIMEOUT_MS);
                connection.setReadTimeout(TIMEOUT_MS);
                for (String name : new String[] { "User-Agent", "Accept", "Referer" }) {
                    String value = headers.get(name);
                    if (value != null) connection.setRequestProperty(name, value);
                }
                body = connection.getInputStream(); // 4xx, 5xx는 IOException
            }
            return body;
        }

        @Override
        public int read() throws IOException {
            return body().read();
        }

        @Override
        public int read(byte[] buffer, int offset, int length) throws IOException {
            return body().read(buffer, offset, length);
        }

        @Override
        public void close() throws IOException {
            if (body != null) body.close();
            if (connection != null) connection.disconnect();
        }
    }
}
