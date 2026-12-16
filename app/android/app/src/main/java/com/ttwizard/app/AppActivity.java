package com.ttwizard.app;

import android.content.Intent;
import android.content.IntentSender;
import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.WebView;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

/**
 * 앱 화면(웹뷰 하나). 홈 화면·앱 서랍의 아이콘은 이 화면을 여는 런처 별칭 `.MainActivity`·`.MainActivityXmas` 다(AndroidManifest.xml, LauncherIcon).
 * update108 전에는 이 클래스가 MainActivity 였다. 런처 이름(.MainActivity)을 그대로 두려고 클래스 이름만 바꿨다: 홈 화면에 둔 아이콘이 그 이름을 가리킨다.
 * 위젯·시간표 링크(App Links)는 이 클래스로 바로 와서 별칭을 켜고 끄는 것과 상관없다.
 */
public class AppActivity extends BridgeActivity {

    /** 보이는 AppActivity 수(이 프로세스, 메인 스레드에서만). 계절 아이콘은 0일 때만 바꾼다 */
    private static int started;

    static boolean visible() {
        return started > 0;
    }

    /** 이 앱이 연 다른 창(사진 고르기·공유 시트·로그인·링크·설정·Play 의 업데이트 창)에서 아직 안 돌아왔다 */
    private static boolean ownWindowOpen;
    /** 그 창을 연 때, 돌아온 뒤에는 돌아온 때(elapsedRealtime, 0 이면 없음) */
    private static long ownWindowAt;
    /** 그 창에 가 있는 것으로 보는 가장 긴 시간. 창에서 홈으로 나가 버린 사람도 이 뒤에는 앱을 내린 것으로 본다 */
    private static final long OWN_AWAY_MS = 30 * 60 * 1000L;
    /** 돌아온 지 이만큼 안에 다시 가려진 것도 그 창 때문으로 본다(공유 시트가 닫히며 고른 앱으로 넘어가는 사이) */
    private static final long OWN_BACK_MS = 3000;

    static void markOwnLaunch() {
        ownWindowOpen = true;
        ownWindowAt = SystemClock.elapsedRealtime();
    }

    /**
     * 앱이 가려진 것이 이 앱이 연 창 때문인가. 사용자가 그 창에서 곧 돌아오니 그동안 앱이 닫히는 일을 하지 않는다(LauncherIcon.mayComeBack:
     * 계절 아이콘 바꾸기, 받은 업데이트 깔기). 창을 연 때로만 재면 공유 시트에서 보낼 앱을 오래 고른 사람을 놓쳐서 돌아왔는지로 본다(update194).
     */
    static boolean leftForOwnWindow() {
        return ownWindowAt > 0 && SystemClock.elapsedRealtime() - ownWindowAt < (ownWindowOpen ? OWN_AWAY_MS : OWN_BACK_MS);
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // 시스템이 뒤에서 정리했다가 되살린 화면과 최근 앱에서 다시 연 화면은 전에 연 주소(위젯의 과목, 시간표 링크)를 그대로 들고 있다. 이미 연 것이라 비운다
        // (update208, QA 12/17: 아이콘으로 열어도 예전 링크가 또 떴다). 이번에 누른 주소는 onNewIntent 로 따로 온다(native.js 의 'ttw:open-url')
        if (savedInstanceState != null || (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) {
            setIntent(new Intent(Intent.ACTION_MAIN).setClass(this, AppActivity.class));
        }
        // 이 앱 안의 플러그인(super.onCreate 보다 먼저 등록한다)
        registerPlugin(ImagePlugin.class); // 시간표 이미지 공유·저장(TTWImage)
        registerPlugin(ShellPlugin.class); // 링크 공유·앱 설정 열기(TTWShell)
        registerPlugin(SharePlugin.class); // 공유 카드의 바로 보내기: 카카오톡·인스타·문자(TTWShare)
        registerPlugin(WidgetPlugin.class); // 홈 화면 위젯 자료(TTWWidget)
        registerPlugin(NotifyPlugin.class); // 폰 알림 설정(TTWNotify, update109)
        registerPlugin(AuthPlugin.class); // 앱 안 구글 로그인(TTWAuth, update111)
        registerPlugin(UpdatePlugin.class); // 앱 안 업데이트: Google Play 의 앱 내 업데이트(TTWUpdate, update118)
        super.onCreate(savedInstanceState);
        // 첫 화면을 그리기 전 웹뷰 바탕을 시작 화면과 같은 색으로(라이트·다크). 흰 화면이 번쩍이지 않게
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.setBackgroundColor(ContextCompat.getColor(this, R.color.launch_background));
        }
    }

    // 앱이 여는 창은 모두 여기를 지난다(startActivity 도 이리로 온다. 사진 고르기·로그인의 결과 받기 창도). 그 뒤 가려지는 것은 사용자가 앱을 내린 것이 아니다
    @SuppressWarnings("deprecation")
    @Override
    public void startActivityForResult(Intent intent, int requestCode, Bundle options) {
        markOwnLaunch();
        super.startActivityForResult(intent, requestCode, options);
    }

    @SuppressWarnings("deprecation")
    @Override
    public void startIntentSenderForResult(IntentSender intent, int requestCode, Intent fillInIntent, int flagsMask, int flagsValues, int extraFlags,
                                           Bundle options) throws IntentSender.SendIntentException {
        markOwnLaunch();
        super.startIntentSenderForResult(intent, requestCode, fillInIntent, flagsMask, flagsValues, extraFlags, options);
    }

    @Override
    public void onStart() {
        super.onStart();
        started++;
    }

    @Override
    public void onResume() {
        super.onResume();
        if (ownWindowOpen) ownWindowAt = SystemClock.elapsedRealtime(); // 연 창에서 돌아왔다
        ownWindowOpen = false;
    }

    @Override
    public void onStop() {
        super.onStop();
        started = Math.max(0, started - 1);
        if (!isChangingConfigurations()) LauncherIcon.sync(this); // 앱이 안 보이게 됐을 때 이달의 아이콘으로(12월 크리스마스)
    }
}
