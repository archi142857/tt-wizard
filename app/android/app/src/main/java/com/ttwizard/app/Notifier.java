package com.ttwizard.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.util.AtomicFile;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.List;
import org.json.JSONArray;

/**
 * 폰 알림 — 백엔드 세션(update109, 법무 11/13, 디자인 '폰 알림' 01·02). 서버 없이 기기 안에서만 알린다(알림 서버·토큰 없음).
 *   채널 둘(사용자가 따로 끈다): class '수업 알림'(대표 시간표 수업의 출발 시각, ClassAlerts), book '편람 알림'(새 학기 수강편람·담은 과목의 시간·강의실 바뀜, BookNews).
 *   이용이 제한된 본인에게는 편람을 보는 때에 하루 한 번 같이 보고 account '계정 알림'으로 알린다(LimitNews, update219). 이 채널은 처음 보낼 때 만들어서 제한된 적이 없으면 폰 설정에 없다.
 *   잠금 화면은 VISIBILITY_PRIVATE + 공개 판('수업 알림 · 곧 출발 시각', '편람 알림 · 수강편람 소식', '계정 알림 · 계정 소식')이라 기기의 '민감한 내용 숨기기'가 먹는다.
 *   작은 아이콘은 디자인 ic_stat_tt(흰 단색), 색은 테마와 상관없이 #415FEC(notify_accent).
 *   알람:
 *     수업 알림은 폰 설정의 '알람 및 리마인더'가 켜져 있으면 정확한 알람 하나로 제때 알린다(SCHEDULE_EXACT_ALARM, 안드로이드 12 부터, update212. QA 12/17: 앱을 며칠 안 연
 *     사람에게는 아래의 알람을 시스템이 하루에 한 번만 울려 줘서 알림이 빠진다). 알람이 핵심인 앱만 쓰는 USE_EXACT_ALARM 은 쓰지 않는다(법무).
 *     꺼져 있으면 알람 둘을 같이 건다(update208): setAndAllowWhileIdle(RTC_WAKEUP, 깊이 잠든 폰에서도 온다)과 setWindow(RTC_WAKEUP, 창을 10분까지로 줄인다).
 *     먼저 온 것이 알리고 둘 다 다시 건다. 언제 거는지는 ClassAlerts.wake: 알릴 때보다 5분쯤 이르거나 늦을 수 있다(화면의 글 '알림은 몇 분 일찍 오거나 늦게 올 수 있어요').
 *     편람 알림 하루 두 번(아침 8시·18시 반 무렵) setWindow(RTC, 한 시간 창, 기기를 깨우지 않는다)에 웹 자료 data/notify.json 을 받아 본다.
 *     밤 10시~아침 8시에는 알리지 않는다(디자인 129판 ⑤: 알람이 밤에 늦게 오면 받지 않고 아침 8시 무렵에 다시 본다).
 *     편람 알림은 처음부터 켜짐, 수업 알림은 꺼짐(디자인 129판 ①). 편람 알림을 저절로 켜는 것은 처리방침 11/15 판 시행일부터다(BookNews.DEFAULT_ON_FROM,
 *     update119). 처리방침 '편람 알림이 켜져 있으면(처음 값) 앱을 열지 않은 때에도 가끔 공개 자료를 받음'.
 *   다시 거는 때: 앱이 위젯 자료를 넘길 때(앱을 켜고·내릴 때, WidgetPlugin), 설정을 바꿀 때와 앱으로 돌아올 때(NotifyPlugin. 폰 설정에서 알림을 켜고 온 때),
 *   WidgetUpdater 가 받을 때(위젯 알람·기기 시각 바뀜·앱 업데이트·폰을 켰을 때. 폰을 끄면 걸린 알람이 지워진다, update208. '알람 및 리마인더'를 켰을 때, update212).
 *   켜고 끈 값·고른 시각은 이 기기(SharedPreferences ttw_notify)에만 둔다.
 */
final class Notifier {

    static final String CLASS = "class";
    static final String BOOK = "book";
    static final String ACCOUNT = "account";
    static final String NOTIFY_URL = "https://archi142857.github.io/tt-wizard/data/notify.json";

    private static final String TAG = "TTWNotify";
    private static final String PREFS = "ttw_notify";
    private static final String KEY_CLASS_ON = "class_on";
    private static final String KEY_LEAD = "lead";
    private static final String KEY_BOOK_ON = "book_on";
    private static final String KEY_OPENED = "opened"; // 앱을 마지막으로 연 때(ms)
    private static final String KEY_CLASS_LAST = "class_last"; // 이때까지의 수업 알림은 알렸다(ms)
    private static final String KEY_BOOK_SEEN = "book_seen"; // 마지막으로 본 바뀜 id
    private static final String KEY_BOOK_TERMS = "book_terms"; // 본 학기들(JSON 배열). 없으면 아직 처음
    private static final String KEY_BOOK_LAST = "book_last"; // 마지막으로 받아 본 때(ms)
    private static final long BOOK_WINDOW_MS = 60 * 60_000L; // 편람 알람의 창(BookNews.nextCheck 의 때부터 한 시간)
    private static final int MAX_BYTES = 512 * 1024;
    private static final String WATCH_FILE = "limit.json"; // 맡아 둔 계정(LimitNews.Watch). 로그인 토큰이 들어 있어 기기 백업에 들어가지 않는 폴더에 둔다
    private static final Object WATCH_LOCK = new Object();

    private Notifier() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static boolean classOn(Context c) {
        return prefs(c).getBoolean(KEY_CLASS_ON, false);
    }

    static boolean bookOn(Context c) {
        return prefs(c).getBoolean(KEY_BOOK_ON, BookNews.onByDefault(Calendar.getInstance(java.util.TimeZone.getTimeZone("Asia/Seoul"))));
    }

    static int lead(Context c) {
        return ClassAlerts.lead(prefs(c).getInt(KEY_LEAD, ClassAlerts.DEFAULT_LEAD));
    }

    /** 화면이 바꾼 값(null 은 그대로). 켜거나 시각을 바꾸면 그 앞 알림은 알리지 않는다 */
    static void set(Context c, Boolean classOn, Integer lead, Boolean bookOn) {
        SharedPreferences p = prefs(c);
        SharedPreferences.Editor e = p.edit();
        long now = System.currentTimeMillis();
        if (classOn != null) {
            if (classOn && !p.getBoolean(KEY_CLASS_ON, false)) e.putLong(KEY_CLASS_LAST, now);
            e.putBoolean(KEY_CLASS_ON, classOn);
        }
        if (lead != null) {
            int l = ClassAlerts.lead(lead);
            if (l != p.getInt(KEY_LEAD, ClassAlerts.DEFAULT_LEAD)) e.putLong(KEY_CLASS_LAST, now);
            e.putInt(KEY_LEAD, l);
        }
        if (bookOn != null) {
            if (!bookOn) e.remove(KEY_BOOK_SEEN).remove(KEY_BOOK_TERMS).remove(KEY_BOOK_LAST); // 다시 켜면 그때부터 본다
            e.putBoolean(KEY_BOOK_ON, bookOn);
        }
        e.apply();
        if (Boolean.TRUE.equals(classOn) || Boolean.TRUE.equals(bookOn)) channels(c);
    }

    /** "granted" | "denied"(물었는데 거절했거나 폰 설정에서 이 앱 알림을 껐음) | "prompt"(아직 묻지 않음, 안드로이드 13 이상) */
    static boolean allowed(Context c) {
        if (Build.VERSION.SDK_INT >= 33
            && ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false;
        return NotificationManagerCompat.from(c).areNotificationsEnabled();
    }

    /** 채널이 켜져 있나(폰 설정에서 그 채널만 끌 수 있다). 안드로이드 8 아래는 채널이 없어 늘 켜짐 */
    static boolean channelOn(Context c, String id) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
        NotificationManager m = c.getSystemService(NotificationManager.class);
        NotificationChannel ch = m == null ? null : m.getNotificationChannel(id);
        return ch == null || ch.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    static void channels(Context c) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        channel(c, CLASS, R.string.notify_class, R.string.notify_class_desc);
        channel(c, BOOK, R.string.notify_book, R.string.notify_book_desc);
    }

    private static void channel(Context c, String id, int name, int desc) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager m = c.getSystemService(NotificationManager.class);
        if (m == null) return;
        NotificationChannel ch = new NotificationChannel(id, c.getString(name), NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription(c.getString(desc));
        ch.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        m.createNotificationChannel(ch);
    }

    /** 알림 하나(head 와 line 은 접었을 때, title 과 text 는 펼쳤을 때의 제목과 글. 펼친 글은 낱말 가운데서 줄이 바뀌지 않게 Wrap 을 거친다). 누르면 앱이 url 을 연다(위젯과 같은 길: AppActivity 의 ACTION_VIEW → native.js launchUrl) */
    @SuppressLint("MissingPermission") // allowed() 가 권한을 본다
    static void post(Context c, String channel, int id, String head, String title, String line, String text, String url) {
        if (!allowed(c)) return;
        channels(c);
        boolean cls = CLASS.equals(channel), account = ACCOUNT.equals(channel);
        if (account) channel(c, ACCOUNT, R.string.notify_account, R.string.notify_account_desc);
        int color = ContextCompat.getColor(c, R.color.notify_accent);
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(url), c, AppActivity.class);
        PendingIntent pi = PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification pub = new NotificationCompat.Builder(c, channel)
            .setSmallIcon(R.drawable.ic_stat_tt)
            .setColor(color)
            .setContentTitle(c.getString(cls ? R.string.notify_class : account ? R.string.notify_account : R.string.notify_book))
            .setContentText(c.getString(cls ? R.string.notify_class_public : account ? R.string.notify_account_public : R.string.notify_book_public))
            .build();
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, channel)
            .setSmallIcon(R.drawable.ic_stat_tt)
            .setColor(color)
            .setContentTitle(head)
            .setContentIntent(pi)
            .setAutoCancel(true)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(pub)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT);
        if (cls) b.setCategory(NotificationCompat.CATEGORY_REMINDER);
        if (!text.isEmpty()) b.setContentText(line).setStyle(new NotificationCompat.BigTextStyle().setBigContentTitle(Wrap.title(title)).bigText(Wrap.text(text)));
        try {
            NotificationManagerCompat.from(c).notify(id, b.build());
        } catch (SecurityException e) {
            Log.w(TAG, "notification not posted", e);
        }
    }

    private static PendingIntent alarm(Context c, String action, int code) {
        Intent i = new Intent(c, NotifyReceiver.class).setAction(action);
        return PendingIntent.getBroadcast(c, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /**
     * 이 앱의 대기 버킷(안드로이드 9 부터, 권한 없이 제 것만 볼 수 있다). 앱을 오래 안 열수록 값이 크고 시스템이 알람을 적게 울려 준다:
     * 활성 10, 작업 중 20(하루 안에 열었거나 위젯을 놓음. 한 시간에 열 번), 자주 30(두 번), 드물게 40(한 번),
     * 제한 45(8일 넘게 안 열음. 하루에 한 번)
     */
    private static int bucket(Context c) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return 10;
        UsageStatsManager m = (UsageStatsManager) c.getSystemService(Context.USAGE_STATS_SERVICE);
        return m == null ? UsageStatsManager.STANDBY_BUCKET_ACTIVE : m.getAppStandbyBucket();
    }

    /**
     * 정확한 알람을 걸 수 있나(폰 설정의 '알람 및 리마인더', update212). 안드로이드 12 와 13 은 켜진 채로 깔리고, 14 부터는 꺼진 채로 깔려 쓰는 사람이 켠다
     * (NotifyPlugin.settings 의 "exact"). null 은 그런 설정이 없는 폰(11 이하)이고 전처럼 창으로 건다
     */
    static Boolean exact(Context c) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return null;
        AlarmManager m = c.getSystemService(AlarmManager.class);
        return m != null && m.canScheduleExactAlarms();
    }

    private static boolean samsung() {
        return "samsung".equalsIgnoreCase(Build.MANUFACTURER);
    }

    /**
     * 갤럭시의 '절전 예외 앱' 목록을 여는 것(update255, QA 12/18). 갤럭시는 사흘쯤 안 쓰고 배터리를 쓰는 앱을 절전 상태로(알람이 묶인다), 16일 안 쓴 앱을 초절전 상태로 보낸다
     * (열기 전에는 알림도 못 보낸다). 막는 길은 쓰는 사람이 앱을 이 목록에 넣는 것뿐이고, 들어 있는지는 앱이 알 수 없다(https://developer.samsung.com/mobile/app-management.html).
     * 갤럭시가 아니거나 그 화면이 없으면 null. 안드로이드 11 부터는 매니페스트 <queries> 에 적은 앱의 화면만 찾는다
     */
    static Intent awake(Context c) {
        if (!samsung()) return null;
        Intent i = new Intent("com.samsung.android.sm.ACTION_OPEN_CHECKABLE_LISTACTIVITY").setPackage("com.samsung.android.lool")
            .putExtra("activity_type", 2); // 0 은 절전 상태 앱, 1 은 초절전 상태 앱, 2 는 절전 예외 앱
        return i.resolveActivity(c.getPackageManager()) == null ? null : i;
    }

    /** 앱을 열었다(NotifyPlugin 이 화면이 보일 때마다 부른다) */
    static void opened(Context c) {
        prefs(c).edit().putLong(KEY_OPENED, System.currentTimeMillis()).apply();
    }

    /** 수업 알람과 편람 알람을 다시 건다(끄거나 알림이 막혔으면 거둔다) */
    static void rearm(Context c) {
        try {
            AlarmManager alarms = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
            if (alarms == null) return;
            SharedPreferences p = prefs(c);
            long now = System.currentTimeMillis();
            boolean ok = allowed(c);
            PendingIntent idlePi = alarm(c, NotifyReceiver.ACTION_CLASS, 1), windowPi = alarm(c, NotifyReceiver.ACTION_CLASS, 3);
            List<ClassAlerts.Alert> next = Collections.emptyList();
            if (ok && classOn(c)) {
                long last = p.getLong(KEY_CLASS_LAST, 0);
                if (last == 0 || last > now + (ClassAlerts.EARLY_MIN + 1) * ClassAlerts.MINUTE) { // 처음이거나 기기 시각이 뒤로 갔다
                    last = now;
                    p.edit().putLong(KEY_CLASS_LAST, last).apply();
                }
                next = ClassAlerts.next(WidgetUpdater.load(c), lead(c), Calendar.getInstance(), last);
            }
            int bucket = bucket(c);
            boolean exact = Boolean.TRUE.equals(exact(c));
            if (next.isEmpty()) {
                alarms.cancel(idlePi);
                alarms.cancel(windowPi);
            } else {
                long[] w = ClassAlerts.wake(now, next.get(0).at, bucket, exact);
                alarms.setWindow(AlarmManager.RTC_WAKEUP, w[1], w[2], windowPi);
                if (exact) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, w[0], idlePi);
                else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, w[0], idlePi);
            }
            PendingIntent bookPi = alarm(c, NotifyReceiver.ACTION_BOOK, 2);
            if (ok && bookOn(c)) {
                long check = BookNews.nextCheck(now, p.getLong(KEY_BOOK_LAST, 0), p.contains(KEY_BOOK_TERMS));
                if (!next.isEmpty() && !exact) check = ClassAlerts.clear(check, next.get(0).at, bucket);
                alarms.setWindow(AlarmManager.RTC, check, BOOK_WINDOW_MS, bookPi);
            } else {
                alarms.cancel(bookPi);
            }
        } catch (RuntimeException e) {
            Log.w(TAG, "alarms not set", e);
        }
    }

    /** 수업 알람이 왔다: 알릴 것이 있으면 알리고(일찍 왔으면 없다) 다음 알람을 건다 */
    static void fireClass(Context c) {
        SharedPreferences p = prefs(c);
        long now = System.currentTimeMillis();
        long last = p.getLong(KEY_CLASS_LAST, now);
        if (classOn(c) && allowed(c)) {
            long opened = p.getLong(KEY_OPENED, 0);
            if (opened == 0) p.edit().putLong(KEY_OPENED, opened = now).apply(); // 앱이 이 판으로 바뀐 뒤 아직 안 열었다: 지금부터 센다
            for (ClassAlerts.Alert a : ClassAlerts.due(WidgetUpdater.load(c), lead(c), Calendar.getInstance(), last)) {
                post(c, CLASS, a.id, a.head, a.title, a.line, samsung() ? ClassAlerts.reminded(a.text, now, opened) : a.text, a.url);
            }
        }
        p.edit().putLong(KEY_CLASS_LAST, Math.max(last, now + ClassAlerts.EARLY_MIN * ClassAlerts.MINUTE)).apply();
        rearm(c);
    }

    /** 편람 알람이 왔다(메인 스레드가 아닌 곳에서 부른다: 네트워크) */
    static void checkBook(Context c) {
        SharedPreferences p = prefs(c);
        if (BookNews.quiet(System.currentTimeMillis()) && p.contains(KEY_BOOK_TERMS)) { // 밤에 늦게 온 알람: 받지 않고 아침 8시 무렵에 다시(디자인 129판 ⑤)
            rearm(c);
            return;
        }
        String json = null;
        try {
            if (!bookOn(c) || !allowed(c)) return;
            json = fetch(NOTIFY_URL);
            if (json != null) {
                List<String> terms = null;
                String raw = p.getString(KEY_BOOK_TERMS, null);
                if (raw != null) {
                    terms = new ArrayList<>();
                    JSONArray a = new JSONArray(raw);
                    for (int i = 0; i < a.length(); i++) terms.add(a.optString(i));
                }
                BookNews.Result r = BookNews.check(json, BookNews.watches(WidgetUpdater.load(c)), p.getString(KEY_BOOK_SEEN, null), terms);
                if (r != null) {
                    for (BookNews.Note n : r.notes) post(c, BOOK, n.id, n.title, n.title, n.line, n.text, n.url);
                    p.edit().putString(KEY_BOOK_SEEN, r.seen).putString(KEY_BOOK_TERMS, new JSONArray(r.terms).toString()).apply();
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "book check failed", e);
        } finally {
            p.edit().putLong(KEY_BOOK_LAST, System.currentTimeMillis()).apply();
            rearm(c);
        }
        if (json != null) checkLimit(c); // 네트워크가 되는 때에만. 다음 알람을 건 뒤라 여기서 오래 걸려 멈춰도 알림이 이어진다
    }

    // ------------------------------------------------------------ 계정 알림(LimitNews, update219)

    private static AtomicFile watchFile(Context c) {
        return new AtomicFile(new File(c.getNoBackupFilesDir(), WATCH_FILE));
    }

    /** 맡아 둔 것. 없거나 깨졌으면 null(WATCH_LOCK 안에서) */
    private static String watched(Context c) {
        try {
            return new String(watchFile(c).readFully(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return null;
        }
    }

    /** null 이면 지운다(WATCH_LOCK 안에서). 적지 못하면 폰 알림만 안 온다: 앱을 켜면 앱이 알린다 */
    private static void keep(Context c, LimitNews.Watch w) {
        AtomicFile file = watchFile(c);
        if (w == null) {
            file.delete();
            return;
        }
        FileOutputStream out = null;
        try {
            out = file.startWrite();
            out.write(w.json().getBytes(StandardCharsets.UTF_8));
            file.finishWrite(out);
        } catch (IOException e) {
            file.failWrite(out);
            Log.w(TAG, "account not kept", e);
        }
    }

    /** 화면이 로그인한 계정을 맡긴다(NotifyPlugin.limitWatch). 빠진 칸이 있으면(로그아웃) 맡아 둔 것을 지운다 */
    static void limitWatch(Context c, String uid, String token, String key, String project) {
        synchronized (WATCH_LOCK) {
            String old = watched(c);
            LimitNews.Watch w = LimitNews.Watch.of(uid, token, key, project, LimitNews.Watch.parse(old));
            if (w == null ? old != null : !w.json().equals(old)) keep(c, w);
        }
    }

    /** 앱이 at 에 걸린 제한을 보여 줬다: 폰 알림으로는 알리지 않는다 */
    static void limitSeen(Context c, long at) {
        synchronized (WATCH_LOCK) {
            LimitNews.Watch w = LimitNews.Watch.parse(watched(c));
            if (w != null && at > w.seen) keep(c, w.saw(at));
        }
    }

    /** 폰 알림으로 마지막에 알린 때(ms). 없으면 0 */
    static long limitTold(Context c) {
        synchronized (WATCH_LOCK) {
            LimitNews.Watch w = LimitNews.Watch.parse(watched(c));
            return w == null ? 0 : w.told;
        }
    }

    /** 본인의 이용 제한을 묻고 알린다. 편람을 받아 본 김에 하루 한 번만이라 로그인했고, 편람 알림이 켜져 있고, 알림을 허용한 사람의 것만 묻는다 */
    private static void checkLimit(Context c) {
        long now = System.currentTimeMillis();
        String before;
        synchronized (WATCH_LOCK) {
            before = watched(c);
        }
        LimitNews.Watch w = LimitNews.Watch.parse(before);
        if (!LimitNews.due(w, now) || BookNews.quiet(now)) return;
        LimitNews.Result r = LimitNews.look(w, Notifier::ask, now);
        if (r == null) return;
        synchronized (WATCH_LOCK) {
            if (!before.equals(watched(c))) return; // 묻는 사이에 로그아웃했거나 앱을 열었다
            keep(c, r.keep);
        }
        if (r.note != null) post(c, ACCOUNT, r.note.id, r.note.title, r.note.title, r.note.text, r.note.text, LimitNews.OPEN_URL);
    }

    // ------------------------------------------------------------ 받기

    /** 공개 자료 하나를 받는다. 못 받으면 null */
    static String fetch(String url) {
        try {
            LimitNews.Reply r = ask(url, null, null);
            return r.status == 200 ? r.body : null;
        } catch (IOException | RuntimeException e) {
            Log.w(TAG, "fetch failed", e);
            return null;
        }
    }

    /** 한 번 묻는다(15초씩, 512 KB 까지). form 이 있으면 보내고, bearer 가 있으면 로그인 증명으로 붙인다. 글은 200 일 때만 읽는다 */
    private static LimitNews.Reply ask(String url, String bearer, String form) throws IOException {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        try {
            con.setConnectTimeout(15_000);
            con.setReadTimeout(15_000);
            con.setRequestProperty("Accept", "application/json");
            if (bearer != null) con.setRequestProperty("Authorization", "Bearer " + bearer);
            if (form != null) {
                con.setDoOutput(true);
                con.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
                try (OutputStream out = con.getOutputStream()) {
                    out.write(form.getBytes(StandardCharsets.UTF_8));
                }
            }
            int status = con.getResponseCode();
            if (status != 200) return new LimitNews.Reply(status, "");
            try (InputStream in = con.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    if (out.size() > MAX_BYTES) throw new IOException("too long");
                }
                return new LimitNews.Reply(status, new String(out.toByteArray(), StandardCharsets.UTF_8));
            }
        } finally {
            con.disconnect();
        }
    }
}
