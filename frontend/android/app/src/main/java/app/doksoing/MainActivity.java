package app.doksoing;

import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // 예스24 표지를 휴대폰에 남기지 않는다 (#174). 남는 캐시(글꼴 등)도 켤 때와 화면을 떠날 때 지운다
        getBridge().setWebViewClient(new CoverWebViewClient(getBridge()));
        webView().getSettings().setCacheMode(WebSettings.LOAD_NO_CACHE);
        webView().clearCache(true);
    }

    @Override
    public void onStop() {
        webView().clearCache(true);
        super.onStop();
    }

    private WebView webView() {
        return getBridge().getWebView();
    }
}
