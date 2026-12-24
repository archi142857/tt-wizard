package com.ttwizard.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import java.util.Calendar;

/**
 * 홈 화면 위젯 넷(다음 수업·오늘 수업·주간 시간표, update71 의 동선 지도)을 다시 그리고 다음 때를 잡는다 — 백엔드 세션(10/30).
 *   자료: 화면이 넘긴 위젯 자료(WidgetData, JSON)를 이 앱의 SharedPreferences("ttw_widgets")에 둔다. 기기 밖으로 보내지 않는다.
 *   다시 그리는 때: 오늘 남은 수업의 시작·끝과 다음 날 0시(WidgetData.nextChange). 부정확 알람(AlarmManager.setWindow, RTC: 기기를 깨우지 않고
 *   화면이 켜질 때 온다)이다(위젯은 제때가 아니어도 된다. 정확한 알람은 수업 알림만 쓴다, Notifier). 창은 5분(11/17, 지금 줄을 5분마다 옮기려고.
 *   안드로이드 12 이상은 10분보다 짧은 창을 곧 울릴 알람이면 되도록 지키고, 못 지키면 10분까지 늘린다)이라 늦으면 그만큼 늦게 바뀐다. 위젯 정보의 updatePeriodMillis(3시간)와 시각·시간대 바뀜·앱 업데이트·폰을 켰을 때(이 받는 곳의 intent-filter)가 받침이다.
 *   주간 시간표 위젯이 놓였으면 오늘 열의 지금 줄(update98)이 보이는 동안 5분마다도 울리고(WidgetData.NOW_STEP), 그때는 주간 시간표만 다시 그린다(WidgetData.nextTick, EXTRA_FULL_AT).
 * 이 클래스는 알람과 시각 바뀜을 받는 BroadcastReceiver 이기도 하다(AndroidManifest.xml). 받을 때마다 계절 앱 아이콘도 맞춘다(LauncherIcon).
 */
public class WidgetUpdater extends BroadcastReceiver {

    static final String ACTION_TICK = "com.ttwizard.app.action.WIDGET_TICK";
    /** 알람에 넣는 '위젯 넷을 다 그릴 때'(밀리초). 그 전에 울리면 지금 줄을 옮기는 알람이라 주간 시간표만 그린다(update98). 없으면 0: 다 그린다 */
    static final String EXTRA_FULL_AT = "com.ttwizard.app.extra.FULL_AT";
    static final int NEXT = 0;
    static final int TODAY = 1;
    static final int WEEK = 2;
    static final int MAP = 3;

    private static final String TAG = "TTWWidget";
    private static final String PREFS = "ttw_widgets";
    private static final String KEY_DATA = "data";
    private static final long WINDOW_MS = WidgetData.NOW_STEP * 60 * 1000L;
    private static final long ICON_WAIT_MS = 3000;
    private static final Class<?>[] PROVIDERS = { NextClassWidget.class, TodayWidget.class, WeekWidget.class, DayMapWidget.class };

    @Override
    public void onReceive(Context context, Intent intent) {
        if (LauncherIcon.due(context)) syncIcon(context.getApplicationContext());
        Notifier.rearm(context); // 폰 알림(update109): 기기 시각 바뀜·앱 업데이트 뒤, 폰을 켰을 때(update208), '알람 및 리마인더'를 켰을 때(update212)도 알람을 다시 건다
        long fullAt = ACTION_TICK.equals(intent.getAction()) ? intent.getLongExtra(EXTRA_FULL_AT, 0) : 0;
        if (System.currentTimeMillis() < fullAt) refreshWeek(context); // 지금 줄만 옮긴다(늦게 와서 다 그릴 때가 지났으면 다 그린다)
        else refreshAll(context);
    }

    /**
     * 계절 아이콘(update108): 0시 알람·기기 날짜 바뀜·앱 업데이트·폰을 켰을 때도 앱이 안 보이면 맞춘다. 바로 바꾸지 않고 ICON_WAIT_MS 뒤에 한다(update243, QA 12/25):
     * 방송이 앱이 열리는 때와 겹치면 화면이 뜨기(onStart) 전에 먼저 와서, 방금 누른 별칭을 끄고 열리던 앱을 닫는다. 안드로이드 15 부터는 강제 중지한 앱을 열 때마다
     * BOOT_COMPLETED 가 같이 오고, 앱을 업데이트하고 바로 다시 열 때는 MY_PACKAGE_REPLACED 가 온다. 조금 뒤에는 열리던 화면이 보여서 LauncherIcon 이 지나간다
     */
    private void syncIcon(Context app) {
        PendingResult hold = goAsync();
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            LauncherIcon.sync(app);
            if (hold != null) hold.finish();
        }, ICON_WAIT_MS);
    }

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** 화면이 넘긴 자료를 둔다. 전과 같으면 false(다시 그릴 일 없음) */
    static boolean save(Context c, String json) {
        if (json.equals(prefs(c).getString(KEY_DATA, null))) return false;
        prefs(c).edit().putString(KEY_DATA, json).apply();
        return true;
    }

    static WidgetData load(Context c) {
        return WidgetData.parse(prefs(c).getString(KEY_DATA, null));
    }

    static int[] ids(Context c, int kind) {
        int[] ids = AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c, PROVIDERS[kind]));
        return ids != null ? ids : new int[0];
    }

    /** 홈 화면에 놓인 위젯 수(넷을 더한 것) */
    static int placed(Context c) {
        int n = 0;
        for (int k = 0; k < PROVIDERS.length; k++) n += ids(c, k).length;
        return n;
    }

    /** 놓인 위젯 모두 */
    static void refreshAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        WidgetData d = load(c);
        Calendar now = Calendar.getInstance();
        for (int k = 0; k < PROVIDERS.length; k++) render(c, m, ids(c, k), k, d, now);
        schedule(c, d, now);
    }

    /** 주간 시간표만: 오늘 열의 지금 줄을 옮길 때(update98) */
    static void refreshWeek(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        WidgetData d = load(c);
        Calendar now = Calendar.getInstance();
        render(c, m, ids(c, WEEK), WEEK, d, now);
        schedule(c, d, now);
    }

    /** 한 종류의 위젯 몇 개(새로 놓았거나 크기를 바꿨을 때) */
    static void update(Context c, AppWidgetManager m, int[] ids, int kind) {
        WidgetData d = load(c);
        Calendar now = Calendar.getInstance();
        render(c, m, ids, kind, d, now);
        schedule(c, d, now);
    }

    /** 위젯을 다 치웠으면 알람도 거둔다 */
    static void reschedule(Context c) {
        schedule(c, load(c), Calendar.getInstance());
    }

    private static void render(Context c, AppWidgetManager m, int[] ids, int kind, WidgetData d, Calendar now) {
        for (int id : ids) {
            try {
                m.updateAppWidget(id, WidgetViews.build(c, kind, d, now, m.getAppWidgetOptions(id)));
            } catch (RuntimeException e) {
                Log.w(TAG, "widget " + kind + " not drawn", e); // 그리던 것이 그대로 남는다
            }
        }
    }

    private static void schedule(Context c, WidgetData d, Calendar now) {
        AlarmManager alarms = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) return;
        Intent tick = new Intent(c, WidgetUpdater.class).setAction(ACTION_TICK);
        if (placed(c) == 0) {
            alarms.cancel(PendingIntent.getBroadcast(c, 0, tick, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
            return;
        }
        long[] at; // {울릴 때, 다 그릴 때}
        if (d != null) {
            at = d.nextTick(now, ids(c, WEEK).length > 0);
        } else {
            Calendar midnight = WidgetData.startOfDay(now);
            midnight.add(Calendar.DAY_OF_MONTH, 1);
            at = new long[] { midnight.getTimeInMillis(), midnight.getTimeInMillis() };
        }
        tick.putExtra(EXTRA_FULL_AT, at[1]); // 같은 알람(받는 곳·action 이 같은 PendingIntent)을 고쳐 잡는다. 덧붙인 값은 같은지 견주지 않는다
        PendingIntent pi = PendingIntent.getBroadcast(c, 0, tick, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        alarms.setWindow(AlarmManager.RTC, at[0], WINDOW_MS, pi);
    }
}
