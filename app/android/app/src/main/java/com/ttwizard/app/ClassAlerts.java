package com.ttwizard.app;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.List;

/**
 * 수업 알림 — 백엔드 세션(update109, 디자인 '폰 알림' 02 ①②, 법무 11/13). 대표 시간표(위젯 자료 WidgetData)의 수업마다 출발 시각 lead 분 전에 알린다.
 *   출발 시각은 다음 수업 위젯과 같은 셈이다: 그날 첫 위치 확정 수업은 출발·도착 지점에서 걷는 분만큼 앞(시작 − 걷기),
 *   앞 수업에서 오면 시작 − 걷기 + 지각(쉬는 시간보다 오래 걸으면 앞 수업이 끝날 때가 출발), 걷는 시간을 모르면(강의실 미정·자료 없음) 시작 시각.
 *   같은 건물이라 걷지 않는 수업(걷기 0분)은 알리지 않는다.
 *   날: 위젯과 같다(WidgetData.Term.on): 개강일~종강일이고 수업 없는 날(공휴일 등)이 아닌 날. 학사 일정이 아직 없는 학기는 어림 기간.
 *   글(정보만): 제목 '유전학, 10:18 출발'(펼쳐도 같다), 글 '12분, 83동 201호까지'(펼치면 장소 앞에 '25동에서'), 지각이면 '18분, 301동 105호까지, 3분 지각',
 *   걷는 시간을 모르면 제목 '유전학, 10:30 시작'과 글 강의실(없으면 '강의실 미정', 디자인 129판 ④). 누르면 위젯처럼 그 시간표의 그 항목 시트(WidgetData.itemUrl).
 * 안드로이드 코드 없이 돈다(tests/widget_java 의 NotifyCheck). 알람·알림은 Notifier.
 */
final class ClassAlerts {

    /** 알림 시각(디자인 '폰 알림' 01 ③): 출발할 때 · 출발 5분 · 10분(처음) · 15분 · 30분 전 */
    static final int[] LEADS = { 0, 5, 10, 15, 30 };
    static final int DEFAULT_LEAD = 10;
    /** 알람이 늦게 와도 출발 시각 뒤 이만큼(분)까지는 알린다. 빠듯할 때의 창 끝(알릴 때 뒤 5분, wake)에 온 것까지 들게 조금 길다 */
    static final int GRACE_MIN = 7;
    /** 알릴 때보다 이만큼(분)까지 일찍 온 알람은 그 자리에서 알린다(제목이 '10:18 출발'이라 조금 일러도 맞는 글이다) */
    static final int EARLY_MIN = 5;
    /** 다음 알림을 찾는 날 수. 다음 학기 시간표를 미리 짜 두고 방학 동안 앱을 안 열어도 개강 첫날에 알린다(update208. 전에는 21일이라 편람 알림을 끈 폰은 안 왔다) */
    static final int HORIZON_DAYS = 60;
    /** 갤럭시는 16일 안 쓴 앱을 열기 전까지 재워서 알림이 끊긴다(Notifier.awake). 앱을 연 지 이만큼(날) 넘으면 펼친 글 끝에 알린다(update255, 디자인 219판) */
    static final int UNOPENED_DAYS = 12;
    /** 알림을 누르면 여는 주소의 앞(WidgetViews.OPEN_URL 과 같다) */
    static final String OPEN_URL = "https://archi142857.github.io/tt-wizard/#tab=mine";

    private ClassAlerts() {}

    static final class Alert {
        final long at; // 알릴 때(ms)
        final long depart; // 출발 시각(ms). 걷는 시간을 모르면 시작 시각
        final int id; // 알림 번호: 같은 날·같은 수업이면 같다(다시 알려도 하나로)
        final String head; // 접힌 제목
        final String title; // 펼친 제목
        final String line; // 접힌 알림에 보일 한 줄
        final String text; // 펼친 글
        final String url;

        Alert(long at, long depart, int id, String head, String title, String line, String text, String url) {
            this.at = at;
            this.depart = depart;
            this.id = id;
            this.head = head;
            this.title = title;
            this.line = line;
            this.text = text;
            this.url = url;
        }
    }

    /** 고른 값이 고를 수 있는 것이 아니면 처음 값 */
    static int lead(int minutes) {
        for (int l : LEADS) if (l == minutes) return l;
        return DEFAULT_LEAD;
    }

    /** '09:05' */
    static String hm(int minute) {
        return String.format(java.util.Locale.ROOT, "%02d:%02d", minute / 60, minute % 60);
    }

    /** 출발 시각(자정부터 분). 걷는 시간을 모르면 -1 */
    static int departOf(WidgetData.Lesson l) {
        if (l.walk < 0) return -1;
        return Math.max(0, l.start - l.walk + (l.fromHome ? 0 : l.late));
    }

    /** 접힌 제목. 펼친 제목과 같다(update225, 디자인 218판) */
    static String headOf(WidgetData.Lesson l) {
        return titleOf(l);
    }

    /**
     * 제목: '유전학, 10:18 출발'. 지각이면 출발은 앞 수업이 끝날 때('동물생리학, 10:15 출발'), 걷는 시간을 모르면 '유전학, 10:30 시작'.
     * 과목명을 먼저 쓴다(사용자 12/19 '과목명을 먼저 쓰자', 디자인 218판): 폭 360 인 폰의 접힌 알림에서 이름이 다 보이는 분반이 75%에서 96%가 된다(2026년 2학기 학사 분반).
     * 이름이 긴 분반은 끝의 출발 시각이 잘리지만 펼치면 보인다. 시작 시각은 쓰지 않고, 이름 뒤의 쉼표가 숫자로 끝나는 이름('수학 2, 10:18 출발')과 시각을 가른다.
     * 알림에는 가운뎃점을 쓰지 않는다(update220, 사용자 12/17)
     */
    static String titleOf(WidgetData.Lesson l) {
        int depart = departOf(l);
        return depart < 0 ? l.name + ", " + hm(l.start) + " 시작" : l.name + ", " + hm(depart) + " 출발";
    }

    /**
     * 접힌 글: '12분, 83동 201호까지'. 늦으면 '18분, 301동 105호까지, 3분 지각'(지각은 뒤에, 사용자 12/18), 강의실이 없으면 '12분 거리'.
     * 걷는 분을 먼저 쓰고 '걷기'는 쓰지 않는다(update226, 사용자 12/19 '밑에 설명에 걷기는 빼고, 시간이 먼저 오는 걸로 바꾸자', 디자인 220판).
     * 걷는 시간을 모르면 강의실만(디자인 129판 ④)
     */
    static String lineOf(WidgetData.Lesson l) {
        return sentence(l, "");
    }

    /** 펼친 글: 앞 수업에서 가면 그 건물을 장소 앞에 넣는다. '12분, 25동에서 83동 201호까지'. 접힌 글에는 넣지 않는다(디자인 12/18, 220판) */
    static String textOf(List<WidgetData.Lesson> day, WidgetData.Lesson l) {
        if (l.walk < 0 || l.fromHome || l.late > 0 || l.place.isEmpty()) return lineOf(l);
        WidgetData.Lesson prev = WidgetData.placedBefore(day, l);
        String from = prev == null ? "" : WidgetData.buildingPart(prev.place);
        return sentence(l, from.isEmpty() ? "" : from + "에서 ");
    }

    /** 앱을 연 때(opened, ms)가 오래됐으면 펼친 글 끝에 한 줄을 더한다. 접힌 글에는 넣지 않는다. 갤럭시에서만 부른다(Notifier.fireClass) */
    static String reminded(String text, long now, long opened) {
        return now - opened > UNOPENED_DAYS * DAY ? text + "\n앱을 한 번 열면 알림이 계속 와요" : text;
    }

    /** 걷는 분, 쉼표, (어디에서) 장소까지, 늦으면 쉼표와 지각 */
    private static String sentence(WidgetData.Lesson l, String from) {
        if (l.walk < 0) return l.place.isEmpty() ? "강의실 미정" : l.place;
        String late = l.late > 0 && !l.fromHome ? ", " + l.late + "분 지각" : "";
        return l.place.isEmpty() ? l.walk + "분 거리" + late : l.walk + "분, " + from + l.place + "까지" + late;
    }

    /** 그날(달력 날) 알릴 것들 */
    static List<Alert> onDay(WidgetData d, int lead, Calendar date) {
        List<Alert> out = new ArrayList<>();
        if (d == null) return out;
        int ymd = WidgetData.ymd(date);
        long midnight = WidgetData.startOfDay(date).getTimeInMillis();
        for (WidgetData.Term t : d.terms) {
            List<WidgetData.Lesson> day = t.on(date);
            for (WidgetData.Lesson l : day) {
                if (l.walk == 0) continue; // 같은 건물: 나설 일이 없다
                int depart = departOf(l);
                int minute = depart >= 0 ? depart : l.start;
                int id = ("class:" + t.sem + ":" + ymd + ":" + l.start + ":" + l.key + ":" + l.name).hashCode();
                out.add(new Alert(midnight + (minute - lead) * 60_000L, midnight + minute * 60_000L, id, headOf(l), titleOf(l), lineOf(l), textOf(day, l),
                    WidgetData.itemUrl(OPEN_URL, t.sem, t.id, l.key)));
            }
        }
        Collections.sort(out, (a, b) -> Long.compare(a.at, b.at));
        return out;
    }

    /**
     * after(ms) 뒤의 첫 알림(같은 때면 여럿). 출발 + GRACE_MIN 이 now 보다 앞인 것은 뺀다. HORIZON_DAYS 안에 없으면 빈 목록.
     * Notifier 가 이 때(at)에 알람을 건다
     */
    static List<Alert> next(WidgetData d, int lead, Calendar now, long after) {
        long nowMs = now.getTimeInMillis();
        Calendar date = WidgetData.startOfDay(now);
        for (int i = 0; i <= HORIZON_DAYS; i++) {
            List<Alert> best = new ArrayList<>();
            for (Alert a : onDay(d, lead, date)) {
                if (a.at <= after || a.depart + GRACE_MIN * 60_000L < nowMs) continue;
                if (best.isEmpty() || a.at < best.get(0).at) {
                    best.clear();
                    best.add(a);
                } else if (a.at == best.get(0).at) {
                    best.add(a);
                }
            }
            if (!best.isEmpty()) return best;
            date.add(Calendar.DAY_OF_MONTH, 1);
        }
        return Collections.emptyList();
    }

    /** 알람이 왔을 때 알릴 것: after 뒤 ~ now + EARLY_MIN 사이의 알림 가운데 출발 + GRACE_MIN 이 지나지 않은 것(어제 밤 늦게 온 알람도 본다) */
    static List<Alert> due(WidgetData d, int lead, Calendar now, long after) {
        long nowMs = now.getTimeInMillis();
        List<Alert> out = new ArrayList<>();
        Calendar date = WidgetData.startOfDay(now);
        date.add(Calendar.DAY_OF_MONTH, -1);
        for (int i = 0; i < 2; i++) {
            for (Alert a : onDay(d, lead, date)) {
                if (a.at > after && a.at <= nowMs + EARLY_MIN * MINUTE && a.depart + GRACE_MIN * 60_000L >= nowMs) out.add(a);
            }
            date.add(Calendar.DAY_OF_MONTH, 1);
        }
        return out;
    }

    // ------------------------------------------------------------ 알람을 언제 거나(update208)

    static final long MINUTE = 60_000L;
    private static final long DAY = 24 * 60 * MINUTE;
    /** 이보다 먼 알림은 먼저 한 번 깨어 그때의 사정(앱 대기 버킷)으로 다시 건다 */
    private static final long FAR = 125 * MINUTE;

    /**
     * at 에 알리려면 알람 둘을 언제 걸지: { 깊이 잠든 폰에서도 울리는 알람(setAndAllowWhileIdle)의 시작, 창 알람(setWindow)의 시작, 창 길이 }(ms).
     *
     *   정확한 알람을 걸 수 있을 때(exact: 폰 설정의 '알람 및 리마인더'가 켜짐, Notifier.exact, update212): 앞의 것을 딱 at 에 건다(setExactAndAllowWhileIdle).
     *     앱을 며칠 안 열어도 시스템이 미루지 않고 몫으로 세지도 않아서 앞에서 깰 일이 없다. 창 알람은 at 1분 뒤에 받침으로만 둔다: at 에 울리면 다시 걸면서
     *     치워지고, 그 설정을 끄면 안드로이드가 정확한 알람만 지우고 앱을 끄므로 이것이 남아 다시 걸어 준다.
     *
     * 그 설정이 꺼져 있으면 시스템은 알람을 창(늦춰도 되는 시간) 안에서 다른 앱의 알람에 얹어 울리고, 얹을 것이 없으면 창 끝에 울린다
     * (안드로이드 12 부터. 그 앞은 창이 시작할 때). 전에는 창의 시작을 at 에 둬서 늘 그 뒤에 왔고, 창이 한 시간까지 길어져 아예 못 알리기도 했다(QA 12/17).
     *   넉넉할 때(대기 버킷 '활성'과 '작업 중'. Notifier.bucket): 창의 '끝'이 at 이 되게 건다. 창은 건 때부터 시작까지의 75%까지 길어지므로
     *     (setAndAllowWhileIdle 은 한 시간, setWindow 는 10분까지) 남은 시간의 4/7 뒤에 시작하면 그 75%인 3/7 이 창이다. 일찍 울리면 알릴 것이 없어(due)
     *     남은 시간으로 다시 건다: 남은 시간이 번번이 절반 아래로 준다.
     *   빠듯할 때: 앱을 하루 넘게 안 열었으면 시스템이 이 앱의 알람을 한 시간에 두 번이나 한 번만 울려 준다(대기 버킷 '자주'와 '드물게').
     *     일찍 울리는 데 그 몫을 쓰면 정작 알릴 때 못 오니, at 앞뒤 5분의 창 하나로 한 번에 알린다.
     *   멀 때(두 시간 남짓 넘게): 한 시간 넘게 앞에서 한 번 깨어(그 몫이 알릴 때까지 되돌아온다) 위 둘 가운데 하나로 다시 건다.
     *   하루에 한 번뿐일 때(대기 버킷 '제한': 앱을 8일 넘게 안 열었다. 방학 뒤 개강 첫날이 그렇다): 앞에서 깨면 그날 몫을 써 버려 알릴 때 못 온다
     *     (QA 12/17). 앞에서 깨지 않고 at 앞뒤 5분의 창 하나만 건다. 일주일 넘게 남았으면 그때는 '제한'일 수 있어 지금 버킷과 상관없이 그렇게 건다
     *     (그 사이 앱을 열면 다시 건다).
     */
    static long[] wake(long now, long at, int bucket, boolean exact) {
        if (exact) return new long[] { at, at + MINUTE, 10 * MINUTE };
        long left = Math.max(0, at - now);
        boolean once = bucket > 40 || left > 7 * DAY;
        if (left > FAR && !once) return new long[] { at - FAR, at - 5 * MINUTE, 10 * MINUTE };
        if (once || bucket > 20) return new long[] { at - 5 * MINUTE, at - 5 * MINUTE, 10 * MINUTE };
        long idle = Math.min(60 * MINUTE, left * 3 / 7), window = Math.min(10 * MINUTE, left * 3 / 7);
        return new long[] { at - idle, at - window, window };
    }

    /**
     * 편람을 받아 볼 때(check 부터 한 시간 창)가 수업 알림 at 의 몫을 먼저 쓰겠으면 at 뒤로 미룬다(Notifier.rearm). 한 시간에 알람 하나만 울려 주는 때
     * (대기 버킷 '드물게')는 앞 한 시간에 걸릴 때, 하루에 하나뿐인 때('제한')는 앞 이틀에 걸릴 때다(시스템이 편람 알람도 하루까지 미뤄서 이틀을 본다).
     * 정확한 알람으로 거는 폰은 수업 알림이 몫을 쓰지 않아 부르지 않는다
     */
    static long clear(long check, long at, int bucket) {
        long before = bucket > 40 ? 2 * DAY : bucket > 30 ? 125 * MINUTE : 0;
        return before > 0 && check <= at + 5 * MINUTE && check + before >= at ? at + 10 * MINUTE : check;
    }
}
