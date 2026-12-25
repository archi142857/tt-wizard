package com.ttwizard.app;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * 폰 알림 설정 — 백엔드 세션(update109). 화면은 app/src/native.js 의 TTW_APP.notify 로 부른다(디자인 '폰 알림' 01).
 *   state    → { permission: "granted"|"denied"|"prompt", classOn, lead, bookOn, channels: { class, book }, exact?, sleep? }. exact 는 폰 설정의 '알람 및 리마인더'가 켜졌나
 *              (켜져 있으면 수업 알림이 제때 온다, update212). 그런 설정이 없는 폰(안드로이드 11 이하)에는 없다.
 *              sleep 은 '절전 예외 앱' 목록을 열 수 있는 갤럭시에서만 true 고 그 밖에는 없다(update255, Notifier.awake)
 *   request  안드로이드 13 이상에서 아직 묻지 않았으면 폰이 알림 권한을 묻는다(부르는 때는 화면이 정한다: 과목이 든 시간표가 처음 보일 때 한 번, 그 뒤에는 권한이 없는 채로 스위치를 켤 때) → state
 *   settings { kind? } 폰의 이 앱 알림 설정을 연다('폰 알림 권한 꺼짐 ↗'). kind 가 "class" 나 "book" 이고 폰에서 그 종류만 꺼 뒀으면 그 종류의 화면을 연다(update208).
 *            "exact" 면 이 앱의 '알람 및 리마인더'를 연다(update212). "sleep" 이면 갤럭시의 '절전 예외 앱' 목록을, 못 열면 이 앱의 정보 화면을 연다(update255)
 *   update   { classOn?, lead?, bookOn? } 준 값만 바꾸고 알람을 다시 건다 → state
 *   limitWatch { uid, token, key, project } 로그인한 계정을 맡는다. 이용 제한을 앱이 꺼져 있을 때도 알리려고(LimitNews, update219). 빈 값이면 맡은 것을 지운다
 *   limitSeen  { at } 앱에서 본 제한(걸린 때, ms) · limitTold → { at } 폰 알림으로 마지막에 알린 때
 * 묻는 권한은 알림 하나다('알람 및 리마인더'는 묻는 창이 없고 쓰는 사람이 폰 설정에서 켠다). 값은 이 기기에만 둔다.
 */
@CapacitorPlugin(name = "TTWNotify", permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) })
public class NotifyPlugin extends Plugin {

    /** 앱이 다시 보일 때: 폰 설정에서 알림을 켜고 돌아왔으면 이때부터 건다(update208. 전에는 앱을 껐다 켜야 걸렸다). 연 때도 적어 둔다(update255) */
    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        Notifier.opened(getContext());
        Notifier.rearm(getContext());
    }

    @PluginMethod
    public void state(PluginCall call) {
        call.resolve(stateOf());
    }

    @PluginMethod
    public void request(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "afterRequest");
            return;
        }
        call.resolve(stateOf());
    }

    @PermissionCallback
    private void afterRequest(PluginCall call) {
        Notifier.rearm(getContext());
        call.resolve(stateOf());
    }

    @PluginMethod
    public void settings(PluginCall call) {
        String pkg = getContext().getPackageName(), kind = call.getString("kind", "");
        Intent i, list = "sleep".equals(kind) ? Notifier.awake(getContext()) : null;
        if (list != null && open(list)) {
            call.resolve();
            return;
        }
        if ("sleep".equals(kind) || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg));
        } else if ("exact".equals(kind) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + pkg));
        } else if ((Notifier.CLASS.equals(kind) || Notifier.BOOK.equals(kind)) && Notifier.allowed(getContext()) && !Notifier.channelOn(getContext(), kind)) {
            // 앱 알림은 켜져 있고 그 종류만 꺼져 있다: 앱 전체 설정에서는 꺼진 종류가 접혀 있어 무엇을 켤지 안 보인다(QA 12/17)
            i = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg).putExtra(Settings.EXTRA_CHANNEL_ID, kind);
        } else {
            i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg);
        }
        if (open(i)) call.resolve();
        else call.reject("settings not opened", "FAILED");
    }

    private boolean open(Intent i) {
        try {
            if (getActivity() != null) getActivity().startActivity(i); // 우리 작업 위에 열어 돌아오면 앱이 그대로
            else getContext().startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    @PluginMethod
    public void update(PluginCall call) {
        Notifier.set(getContext(), call.getBoolean("classOn"), call.getInt("lead"), call.getBoolean("bookOn"));
        Notifier.rearm(getContext());
        call.resolve(stateOf());
    }

    @PluginMethod
    public void limitWatch(PluginCall call) {
        Notifier.limitWatch(getContext(), call.getString("uid"), call.getString("token"), call.getString("key"), call.getString("project"));
        call.resolve();
    }

    @PluginMethod
    public void limitSeen(PluginCall call) {
        Notifier.limitSeen(getContext(), call.getData().optLong("at", 0));
        call.resolve();
    }

    @PluginMethod
    public void limitTold(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("at", Notifier.limitTold(getContext()));
        call.resolve(ret);
    }

    private JSObject stateOf() {
        String permission;
        if (Build.VERSION.SDK_INT >= 33) {
            PermissionState s = getPermissionState("notifications");
            permission = s == PermissionState.GRANTED ? "granted" : s == PermissionState.DENIED ? "denied" : "prompt";
        } else {
            permission = "granted";
        }
        if ("granted".equals(permission) && !Notifier.allowed(getContext())) permission = "denied"; // 폰 설정에서 이 앱 알림을 껐다
        JSObject channels = new JSObject();
        channels.put("class", Notifier.channelOn(getContext(), Notifier.CLASS));
        channels.put("book", Notifier.channelOn(getContext(), Notifier.BOOK));
        JSObject ret = new JSObject();
        ret.put("permission", permission);
        ret.put("classOn", Notifier.classOn(getContext()));
        ret.put("lead", Notifier.lead(getContext()));
        ret.put("bookOn", Notifier.bookOn(getContext()));
        ret.put("channels", channels);
        Boolean exact = Notifier.exact(getContext());
        if (exact != null) ret.put("exact", exact.booleanValue());
        if (Notifier.awake(getContext()) != null) ret.put("sleep", true);
        return ret;
    }
}
