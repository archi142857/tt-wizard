package com.ttwizard.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

/**
 * 앱 셸이 화면에 빌려주는 기기 기능 — 백엔드 세션(10/30). 화면은 app/src/native.js 의 TTW_APP.shareLink·openSettings 로 부른다.
 *   shareText     글(시간표 링크) 공유: 공유 시트(ACTION_SEND text/plain, EXTRA_TEXT). title 은 선택 창 제목과 미리보기 제목.
 *                 안드로이드 웹뷰에는 navigator.share 가 없어서 앱이 맡는다(프론트엔드 10/23 요청).
 *   openSettings  이 앱의 설정 화면(앱 정보). 사진 저장 권한을 거절한 뒤 다시 켤 곳(화면: '사진 접근이 꺼져 있어요' [설정]).
 *   launch        { firstRun }: 이 설치로 처음 켰다(update167). 화면은 TTW_APP.firstRun 으로 본다(아래 firstRun).
 * 권한을 쓰지 않는다. 실패는 "FAILED" 로 거절한다.
 */
@CapacitorPlugin(name = "TTWShell")
public class ShellPlugin extends Plugin {

    @PluginMethod
    public void shareText(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.isEmpty()) {
            call.reject("no text");
            return;
        }
        String title = call.getString("title", "");
        if (title == null) title = "";
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, text);
        if (!title.isEmpty()) send.putExtra(Intent.EXTRA_TITLE, title); // 안드로이드 10 이상 공유 시트의 미리보기 제목
        try {
            getActivity().startActivity(Intent.createChooser(send, title));
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "share failed", "FAILED");
        }
    }

    // 설치 뒤 첫 실행(update167, 사용자 12/2 '재설치뿐만 아니라 처음 설치한 사람의 입장에서도 시뮬레이션', 프론트엔드 12/2 ⓐ). 지웠다 다시 깔면 안드로이드 자동 백업이
    // 웹뷰 기록(localStorage)을 되살려 화면이 '처음 켠 기기'로 보지 못하고 처음 안내를 건너뛴다. 그래서 백업에 들어가지 않는 자리(getNoBackupFilesDir)에 표시를 두고,
    // 표시가 없고 처음 깐 때와 마지막 업데이트가 같으면(이 판으로 새로 깔았다) 첫 실행이다. 업데이트한 사람은 처음 깐 때가 더 일러 아니다.
    // 처음 물을 때 표시를 두고, 같은 프로세스 안에서는 같은 답이다(되살린 기록으로 화면을 다시 여는 reload 뒤에도 첫 실행). 못 보면 아니다
    private static Boolean firstRun = null;

    static synchronized boolean firstRun(Context ctx) {
        if (firstRun != null) return firstRun;
        boolean first = false;
        try {
            File mark = new File(ctx.getNoBackupFilesDir(), "launched");
            if (!mark.exists()) {
                PackageManager pm = ctx.getPackageManager();
                PackageInfo info = Build.VERSION.SDK_INT >= 33
                    ? pm.getPackageInfo(ctx.getPackageName(), PackageManager.PackageInfoFlags.of(0))
                    : pm.getPackageInfo(ctx.getPackageName(), 0);
                first = info.firstInstallTime == info.lastUpdateTime;
                mark.createNewFile();
            }
        } catch (Exception e) {
            first = false;
        }
        firstRun = first;
        return first;
    }

    @PluginMethod
    public void launch(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("firstRun", firstRun(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null));
            getActivity().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "settings failed", "FAILED");
        }
    }
}
