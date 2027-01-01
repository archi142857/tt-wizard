package com.ttwizard.app;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.function.BiPredicate;
import java.util.function.DoubleUnaryOperator;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 홈 화면 위젯이 읽는 자료와 '지금 무엇을 보일지' — 백엔드 세션(10/30).
 * 자료는 app/src/native.js 가 기기 저장소의 대표 시간표로 web/js/timetables.js 의 widgetDataFromStore 를 돌려 TTWWidget.update 로 넘기고
 * WidgetPlugin 이 기기 안(SharedPreferences)에 둔 JSON 이다(update68):
 *   { v, colors: "item"|"cls", home, scheme, themeOff, terms: [{ sem, id, label, title, from, to, days: [[{ name, k, place, b, start, end, color, cls, tree, walk, from, late }] × 7],
 *     untimed, untimedItems: [{ name, k, color, cls, tree }] }] }
 * (b = 건물 id, home = 출발·도착 지점 id: 동선 지도 위젯이 길을 그린다. update70 에서 더함, 없으면 "".
 *  back = 그날 마지막 위치 확정 수업에만, 출발·도착 지점으로 돌아가는 분: 동선 지도 위젯의 걷기 합. update71.
 *  id = 대표 시간표 id, k = 항목 열쇠: 수업을 누르면 앱이 그 항목 시트를 연다(itemUrl). update77, 옛 자료면 "".
 *  scheme = 테마 탭에서 고른 "light"|"dark"(그 밖은 기본 = 기기 설정), themeOff = 그 해에 끈 이벤트 테마 "xmas-2026": 위젯이 앱 테마로 그린다(theme). update78.
 *  학기의 start·end·skip = 개강일·종강일·수업 없는 날(학사 일정이 있는 학기만). 없으면 from~to 를 다 수업하는 날로 본다. update208.
 *  tree = 크리스마스 트리 자리 "star"|"leaf-1"…"leaf-6"|"trunk"(timetables.js treeSlots): 크리스마스이고 과목별이면 칸·점을 이 자리 색으로. update142, 옛 자료면 없음.
 *  untimed = 시간이 정해지지 않은 강의의 수, untimedItems = 그 강의들: 주간 시간표가 격자 아래에 줄로 보인다. update277, 옛 자료면 수만 있다)
 * 위젯은 앱이 꺼져 있어도 이 자료와 기기 시각만으로 그린다. 이 클래스는 안드로이드 화면 코드를 쓰지 않는다(org.json 과 Calendar 만).
 */
final class WidgetData {

    static final int MAX_CHARS = 256 * 1024; // 이보다 긴 자료는 읽지 않는다

    /** 크리스마스 트리 자리 이름(timetables.js TREE_SLOTS 와 같은 차례): 별(맨 위) · 잎 1~6(위는 옅고 아래는 짙다) · 줄기(맨 아래) */
    static final String[] TREE = { "star", "leaf-1", "leaf-2", "leaf-3", "leaf-4", "leaf-5", "leaf-6", "trunk" };

    /** 자리 이름 → TREE 의 차례, 모르면 -1 */
    static int treeIndex(String s) {
        for (int i = 0; i < TREE.length; i++) if (TREE[i].equals(s)) return i;
        return -1;
    }

    /** 수업 하나(그날 시작 차례) */
    static final class Lesson {
        final String name;
        final String place; // "301동 118호", 강의실 미정이면 ""
        final String cls; // "req" | "elec" | "gen" | "etc"
        final int start;
        final int end; // 자정부터 분
        final int color; // 0~7
        final int tree; // 크리스마스 트리 자리(TREE 차례: 0 별, 1~6 잎, 7 줄기. 디자인 157판, update142). 옛 자료면 -1(색 번호로 칠한다)
        final int walk; // 앞 자리에서 걷는 분, 모르면 -1
        final boolean fromHome; // 그날 첫 위치 확정 수업(출발 지점에서 걷는다)
        final int late; // 앞 수업에서 오면 늦는 분
        final String b; // 건물 id(이동시간 지점 "301"), 강의실 미정이면 ""
        final int back; // 그날 마지막 위치 확정 수업이면 출발·도착 지점으로 돌아가는 분, 아니면(모르면) -1
        final String key; // 항목 열쇠(timetables.js itemKey: '교과목번호-강좌번호', 직접 넣은 일정은 그 id). 모르면 ""

        Lesson(String name, String place, String cls, int start, int end, int color, int walk, boolean fromHome, int late) {
            this(name, place, cls, start, end, color, walk, fromHome, late, "", -1, "");
        }

        Lesson(String name, String place, String cls, int start, int end, int color, int walk, boolean fromHome, int late, String b, int back) {
            this(name, place, cls, start, end, color, walk, fromHome, late, b, back, "");
        }

        Lesson(String name, String place, String cls, int start, int end, int color, int walk, boolean fromHome, int late, String b, int back,
               String key) {
            this(name, place, cls, start, end, color, walk, fromHome, late, b, back, key, -1);
        }

        Lesson(String name, String place, String cls, int start, int end, int color, int walk, boolean fromHome, int late, String b, int back,
               String key, int tree) {
            this.tree = tree >= 0 && tree < TREE.length ? tree : -1;
            this.key = key == null ? "" : key;
            this.b = b == null ? "" : b;
            this.back = back;
            this.name = name;
            this.place = place;
            this.cls = cls;
            this.start = start;
            this.end = end;
            this.color = color;
            this.walk = walk;
            this.fromHome = fromHome;
            this.late = late;
        }

        /** 출발 지점에서 이 수업에 가려면 나서야 하는 시각(분). 모르면 -1 */
        int leave() {
            return fromHome && walk >= 0 ? start - walk : -1;
        }
    }

    /** 대표 시간표가 있는 학기 하나 */
    static final class Term {
        final String sem;
        final String id; // 대표 시간표 id(모르면 "")
        final String label; // "2026년 2학기"
        final String title; // 대표 시간표 이름
        final int from;
        final int to; // 위젯이 이 학기를 보이는 날들(yyyymmdd)
        final int start;
        final int end; // 수업하는 날들: 학사 일정의 개강일~종강일, 그 자료가 없는 학기는 from~to
        final Set<Integer> skip; // 그 사이의 수업 없는 날(공휴일)
        final List<List<Lesson>> days; // 월(0)~일(6)
        final int untimed; // 시간이 정해지지 않은 강의의 수
        final List<Lesson> untimedItems; // 그 강의들(넣은 차례. 이름, 열쇠, 색만 있다). 옛 자료면 수가 있어도 비어 있다(update277)

        Term(String sem, String label, String title, int from, int to, List<List<Lesson>> days, int untimed) {
            this(sem, "", label, title, from, to, days, untimed);
        }

        Term(String sem, String id, String label, String title, int from, int to, List<List<Lesson>> days, int untimed) {
            this(sem, id, label, title, from, to, from, to, Collections.emptySet(), days, untimed, Collections.emptyList());
        }

        Term(String sem, String id, String label, String title, int from, int to, int start, int end, Set<Integer> skip, List<List<Lesson>> days,
             int untimed, List<Lesson> untimedItems) {
            this.start = start;
            this.end = end;
            this.skip = skip;
            this.sem = sem;
            this.id = id == null ? "" : id;
            this.label = label;
            this.title = title;
            this.from = from;
            this.to = to;
            this.days = days;
            this.untimed = untimed;
            this.untimedItems = untimedItems;
        }

        boolean timed() {
            for (List<Lesson> d : days) if (!d.isEmpty()) return true;
            return false;
        }

        /** 그날(달력)의 수업. 개강 전, 종강 뒤, 수업 없는 날이면 빈 목록 */
        List<Lesson> on(Calendar date) {
            int day = ymd(date);
            if (day < start || day > end || skip.contains(day)) return Collections.emptyList();
            return days.get(weekday(date));
        }
    }

    final String colors; // "item" | "cls"
    final String home; // 출발·도착 지점 id(모르면 "")
    final String scheme; // 앱 테마 탭에서 고른 것: "system"(기본 = 기기 설정) | "light" | "dark"
    final String themeOff; // 그 해에 끈 이벤트 테마('xmas-2026', 앱 seasonTheme 의 event). 없으면 ""
    final List<Term> terms;

    private WidgetData(String colors, String home, String scheme, String themeOff, List<Term> terms) {
        this.colors = colors;
        this.home = home == null ? "" : home;
        this.scheme = "light".equals(scheme) || "dark".equals(scheme) ? scheme : "system";
        this.themeOff = themeOff == null ? "" : themeOff;
        this.terms = terms;
    }

    /** 자료 JSON → WidgetData. 비었거나 깨졌으면 null(위젯은 '앱을 열면 시간표가 보여요') */
    static WidgetData parse(String json) {
        if (json == null || json.isEmpty() || json.length() > MAX_CHARS) return null;
        try {
            JSONObject root = new JSONObject(json);
            if (root.optInt("v", 0) < 1) return null;
            JSONArray rawTerms = root.optJSONArray("terms");
            List<Term> terms = new ArrayList<>();
            for (int i = 0; rawTerms != null && i < rawTerms.length(); i++) {
                Term t = term(rawTerms.optJSONObject(i));
                if (t != null) terms.add(t);
            }
            return new WidgetData("cls".equals(root.optString("colors")) ? "cls" : "item", root.optString("home", ""), root.optString("scheme", ""),
                root.optString("themeOff", ""), terms);
        } catch (JSONException e) {
            return null;
        }
    }

    private static Term term(JSONObject o) {
        if (o == null) return null;
        int from = parseDay(o.optString("from")), to = parseDay(o.optString("to"));
        JSONArray rawDays = o.optJSONArray("days");
        if (from < 0 || to < from || rawDays == null) return null;
        int first = parseDay(o.optString("start")), last = parseDay(o.optString("end")); // 개강일, 종강일
        Set<Integer> skip = new HashSet<>();
        if (first < 0 || last < first) { // 학사 일정이 없는 학기
            first = from;
            last = to;
        } else {
            JSONArray off = o.optJSONArray("skip");
            for (int i = 0; off != null && i < off.length(); i++) skip.add(parseDay(off.optString(i, "")));
        }
        List<List<Lesson>> days = new ArrayList<>();
        for (int d = 0; d < 7; d++) {
            List<Lesson> list = new ArrayList<>();
            JSONArray raw = rawDays.optJSONArray(d);
            for (int i = 0; raw != null && i < raw.length(); i++) {
                JSONObject x = raw.optJSONObject(i);
                if (x == null) continue;
                int start = x.optInt("start", -1), end = x.optInt("end", -1);
                if (start < 0 || end <= start || end > 24 * 60) continue;
                int walk = x.isNull("walk") ? -1 : x.optInt("walk", -1);
                list.add(new Lesson(x.optString("name", ""), x.optString("place", ""), x.optString("cls", "etc"), start, end,
                    Math.floorMod(x.optInt("color", 0), 8), walk, !"class".equals(x.optString("from")), Math.max(0, x.optInt("late", 0)),
                    x.optString("b", ""), x.isNull("back") ? -1 : x.optInt("back", -1), x.optString("k", ""), treeIndex(x.optString("tree", ""))));
            }
            Collections.sort(list, (a, b) -> a.start != b.start ? Integer.compare(a.start, b.start) : Integer.compare(a.end, b.end));
            days.add(list);
        }
        List<Lesson> loose = new ArrayList<>();
        JSONArray rawLoose = o.optJSONArray("untimedItems");
        for (int i = 0; rawLoose != null && i < rawLoose.length(); i++) {
            JSONObject x = rawLoose.optJSONObject(i);
            if (x == null) continue;
            loose.add(new Lesson(x.optString("name", ""), "", x.optString("cls", "etc"), 0, 0, Math.floorMod(x.optInt("color", 0), 8), -1, true, 0, "", -1,
                x.optString("k", ""), treeIndex(x.optString("tree", ""))));
        }
        return new Term(o.optString("sem", ""), o.optString("id", ""), o.optString("label", ""), o.optString("title", ""), from, to, first, last, skip, days,
            Math.max(0, o.optInt("untimed", 0)), loose);
    }

    /** "2026-09-01" → 20260901, 아니면 -1 */
    static int parseDay(String s) {
        if (s == null || !s.matches("\\d{4}-\\d{2}-\\d{2}")) return -1;
        return Integer.parseInt(s.substring(0, 4)) * 10000 + Integer.parseInt(s.substring(5, 7)) * 100 + Integer.parseInt(s.substring(8, 10));
    }

    static int ymd(Calendar c) {
        return c.get(Calendar.YEAR) * 10000 + (c.get(Calendar.MONTH) + 1) * 100 + c.get(Calendar.DAY_OF_MONTH);
    }

    /** 월 = 0 … 일 = 6 */
    static int weekday(Calendar c) {
        return (c.get(Calendar.DAY_OF_WEEK) + 5) % 7;
    }

    static int minuteOfDay(Calendar c) {
        return c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE);
    }

    /** 그날 0시 */
    static Calendar startOfDay(Calendar c) {
        Calendar d = (Calendar) c.clone();
        d.set(Calendar.HOUR_OF_DAY, 0);
        d.set(Calendar.MINUTE, 0);
        d.set(Calendar.SECOND, 0);
        d.set(Calendar.MILLISECOND, 0);
        return d;
    }

    /**
     * 오늘 보일 학기: 수업하는 날들에 오늘이 든 학기, 없으면 가장 먼저 개강하는 앞으로의 학기. 없으면 null.
     * 종강 뒤에도 from~to 안이면(보강 기간) 다음 학기에 수업이 든 대표 시간표가 있을 때만 그 학기로 넘어간다(없으면 주간 시간표에서 이번 학기를 계속 본다)
     */
    Term termOn(Calendar now) {
        int day = ymd(now);
        Term shown = null, next = null;
        for (Term t : terms) {
            if (t.start <= day && day <= t.end) return t;
            if (t.start > day) {
                if (next == null || t.start < next.start) next = t;
            } else if (shown == null && day <= t.to) {
                shown = t;
            }
        }
        return shown == null || (next != null && next.timed()) ? next : shown;
    }

    // ------------------------------------------------------------ 위젯 테마(update78, 11/2 사용자: 위젯도 "색깔이 테마에 맞춰서 바뀌게". 디자인 106판 '테마')

    /** 위젯이 그리는 한 벌: 기기 설정을 따르는 라이트·다크(layout·layout-night), 고른 라이트, 고른 다크, 크리스마스 */
    static final int DEVICE = 0;
    static final int LIGHT = 1;
    static final int DARK = 2;
    static final int XMAS = 3;

    /**
     * 이벤트 테마 {이름, 시작 MM-DD, 끝 MM-DD(그날까지, 기기 날짜)}: web/js/app.js 의 THEMES·index.html 머리의 스크립트와 같은 기간이다(tests/test_widgets.py 가 견준다).
     * 앱처럼 켜져 있으면 고른 라이트·다크보다 앞선다(기기가 다크여도 한 벌). 테마를 더하면 그 한 벌의 자원도 더한다(scripts/widget_themes.py)
     */
    static final String[][] THEMES = { { "xmas", "12-01", "12-31" } };

    /**
     * 지금 그릴 한 벌(앱 화면과 같은 판단): 기간 안의 이벤트 테마(그 해에 끄지 않았으면) → 고른 라이트·다크 → 기본(기기 설정).
     * 기간은 그릴 때의 날짜로 정한다: 다음 날 0시에 다시 그리므로(nextChange) 앱을 열지 않아도 12월 1일 0시에 바뀐다
     */
    int theme(Calendar now) {
        String md = String.format(java.util.Locale.ROOT, "%02d-%02d", now.get(Calendar.MONTH) + 1, now.get(Calendar.DAY_OF_MONTH));
        for (String[] t : THEMES) {
            if (md.compareTo(t[1]) >= 0 && md.compareTo(t[2]) <= 0 && !themeOff.equals(t[0] + "-" + now.get(Calendar.YEAR))) return XMAS;
        }
        if ("light".equals(scheme)) return LIGHT;
        if ("dark".equals(scheme)) return DARK;
        return DEVICE;
    }

    /** 다음 수업 위젯이 보일 것 */
    static final class Next {
        static final int TODAY = 0; // 오늘 남은 수업(지금 수업 중이면 그다음)
        static final int NOW = 1; // 지금 수업이 오늘 마지막
        static final int LATER = 2; // 오늘은 끝: 다음 수업 날의 첫 수업

        final int kind;
        final Lesson lesson;
        final Lesson current; // 지금 수업 중이면 그 수업(아니면 null)
        final Calendar day; // 그 수업의 날(0시)
        final int daysAhead; // 오늘부터 며칠 뒤

        Next(int kind, Lesson lesson, Lesson current, Calendar day, int daysAhead) {
            this.kind = kind;
            this.lesson = lesson;
            this.current = current;
            this.day = day;
            this.daysAhead = daysAhead;
        }
    }

    /** 지금 시각에 보일 다음 수업. 학기에 수업이 없거나 학기가 끝나 가는 날까지 없으면 null */
    static Next next(Term t, Calendar now) {
        Calendar today = startOfDay(now);
        int min = minuteOfDay(now);
        Lesson current = null;
        for (Lesson l : t.on(today)) {
            if (l.start > min) return new Next(Next.TODAY, l, current, today, 0);
            if (l.end > min) current = l;
        }
        if (current != null) return new Next(Next.NOW, current, current, today, 0);
        Calendar d = (Calendar) today.clone();
        for (int ahead = 1; ahead <= 400; ahead++) {
            d.add(Calendar.DAY_OF_MONTH, 1);
            if (ymd(d) > t.end) return null;
            List<Lesson> list = t.on(d);
            if (!list.isEmpty()) return new Next(Next.LATER, list.get(0), null, (Calendar) d.clone(), ahead);
        }
        return null;
    }

    /** 다음에 위젯을 다시 그릴 때(밀리초): 오늘 남은 수업의 시작·끝, 다음 날 0시 가운데 가장 이른 것 */
    long nextChange(Calendar now) {
        Calendar midnight = startOfDay(now);
        midnight.add(Calendar.DAY_OF_MONTH, 1);
        long at = midnight.getTimeInMillis();
        Term t = termOn(now);
        if (t == null) return at;
        int min = minuteOfDay(now);
        Calendar today = startOfDay(now);
        for (Lesson l : t.on(today)) {
            for (int m : new int[] { l.start, l.end }) {
                if (m > min) {
                    Calendar c = (Calendar) today.clone();
                    c.add(Calendar.MINUTE, m);
                    at = Math.min(at, c.getTimeInMillis());
                }
            }
        }
        return at;
    }

    // ------------------------------------------------------------ 주간 시간표의 지금 줄(update98, 사용자 11/12 "현재 시간이 해당하는 날에 가로 막대로")

    /** 지금 줄을 옮겨 그리는 간격(분). 부정확 알람이라 조금씩 늦게 옮긴다(화면이 꺼져 있던 동안 지난 때는 켜자마자).
     *  사용자 11/17 '지금 29분인데 딱 중간이 아닌 것 같음'으로 10분에서 5분으로(줄은 그 사이 가운데에, nowLineTime) */
    static final int NOW_STEP = 5;

    /**
     * 주간 격자 오늘 열에 지금 줄을 그릴 분(자정부터). 오늘이 그 학기 안(오늘 열을 칠하는 때와 같다)이고 보이는 요일이며
     * 그 격자에 보이는 시각 h [시작 시, 끝 시) 안일 때만, 아니면 -1. 오늘 수업이 없어도 그린다.
     * 시간이 정해진 수업이 하나도 없으면 견줄 수업이 없어 긋지 않는다(디자인 12/27: 5분마다 다시 그릴 까닭도 없다)
     */
    static int nowLine(Term t, Calendar now, int[] h) {
        if (t == null || !t.timed()) return -1;
        int day = ymd(now);
        if (day < t.from || day > t.to || weekday(now) >= dayCount(t)) return -1;
        int min = minuteOfDay(now);
        return h[0] * 60 <= min && min < h[1] * 60 ? min : -1;
    }

    /**
     * 지금 줄을 그릴 시각: 그린 줄은 다음 칸(NOW_STEP 의 배수, nextNowLine)에 다시 그릴 때까지 남으므로 지금과 다음 칸 사이의 가운데.
     * 그린 시각에 세우면 다음 그릴 때까지 줄이 늘 늦었다(사용자 11/17 '지금 29분인데 딱 중간이 아닌 것 같음'). 다음 칸은 자정을 넘지 않아 날은 그대로다
     */
    static Calendar nowLineTime(Calendar now) {
        int sec = minuteOfDay(now) * 60 + now.get(Calendar.SECOND);
        int next = (minuteOfDay(now) / NOW_STEP + 1) * NOW_STEP * 60;
        Calendar c = (Calendar) now.clone();
        c.add(Calendar.SECOND, (next - sec) / 2);
        return c;
    }

    /**
     * 지금 줄을 다시 그릴 때(밀리초): 보이기 전이면 보이기 시작할 때, 보이는 동안 다음 칸(NOW_STEP 분, 끝 시각에 지운다).
     * 오늘 더 그릴 줄이 없으면 Long.MAX_VALUE(그 뒤는 nextChange 의 다음 날 0시).
     * 알람은 위젯의 크기를 모르니 빈 시간을 빼지 않은 시각(hours)으로 본다
     */
    long nextNowLine(Calendar now) {
        Term t = termOn(now);
        if (t == null || !t.timed()) return Long.MAX_VALUE;
        int day = ymd(now), days = dayCount(t);
        if (day < t.from || day > t.to || weekday(now) >= days) return Long.MAX_VALUE;
        int[] h = hours(t, days);
        int min = minuteOfDay(now), lo = h[0] * 60, hi = h[1] * 60;
        if (min >= hi) return Long.MAX_VALUE;
        Calendar c = startOfDay(now);
        c.add(Calendar.MINUTE, min < lo ? lo : Math.min((min / NOW_STEP + 1) * NOW_STEP, hi));
        return c.getTimeInMillis();
    }

    /**
     * 다음 알람 {울릴 때, 위젯 넷을 다 그릴 때}(밀리초, WidgetUpdater.schedule). week = 주간 시간표 위젯이 놓였는지:
     * 그러면 지금 줄을 옮길 때에도 울리고, 그때가 다 그릴 때보다 이르면 주간 시간표만 그린다(동선 지도 그림까지 5분마다 다시 그리지 않게)
     */
    long[] nextTick(Calendar now, boolean week) {
        long full = nextChange(now);
        return new long[] { week ? Math.min(full, nextNowLine(now)) : full, full };
    }

    /**
     * 다음 수업 위젯의 큰 줄과 그 아래 줄(update70, 사용자: 출발·걷기가 "내용의 중심이 되도록 크고 잘 보이게").
     *   LEAVE  그날 첫 수업(출발 지점에서): 큰 줄 '14:44 출발', 아래 '걷기 16분'
     *   WALK   앞 수업에서: 큰 줄 '걷기 8분', 아래 '25동에서'(앞 위치 확정 수업의 건물)와 늦으면 '5분 지각'(update77. 전에는 '5분 늦음')
     *   END    지금 수업이 오늘 마지막: 큰 줄 '16:50 끝', 아래 '오늘 마지막 수업'
     *   START  걷는 시간을 모름(강의실 미정, 이동시간 자료 없음): 큰 줄 '15:00 시작'
     */
    static final class Hero {
        static final int LEAVE = 0;
        static final int WALK = 1;
        static final int END = 2;
        static final int START = 3;

        final int kind;
        final int minute; // LEAVE 나설 시각, END 끝 시각, START 시작 시각(자정부터 분). WALK 는 -1
        final int walk; // 걷는 분(모르면 -1)
        final String from; // WALK 의 앞 건물 '25동'(모르면 "")
        final int late;

        Hero(int kind, int minute, int walk, String from, int late) {
            this.kind = kind;
            this.minute = minute;
            this.walk = walk;
            this.from = from;
            this.late = late;
        }
    }

    static Hero hero(Term t, Next n) {
        Lesson l = n.lesson;
        if (n.kind == Next.NOW) return new Hero(Hero.END, l.end, -1, "", 0);
        if (l.walk < 0) return new Hero(Hero.START, l.start, -1, "", 0);
        if (l.fromHome) return new Hero(Hero.LEAVE, Math.max(0, l.leave()), l.walk, "", 0);
        Lesson prev = placedBefore(t.on(n.day), l);
        return new Hero(Hero.WALK, -1, l.walk, prev == null ? "" : buildingPart(prev.place), l.late);
    }

    /**
     * 그날 l 앞의 강의실이 정해진 수업 가운데 마지막(걷기의 출발 자리). 없으면 null.
     * 건물 id(b)로 본다: 직접 넣은 일정의 장소 글(건물 없이 적은 곳, update148)은 걷는 시간을 재는 자리가 아니라 출발 자리가 아니다.
     * 그날 b 가 하나도 없는 자료(b 를 넣기 전 옛 자료)만 강의실 표기로 본다
     */
    static Lesson placedBefore(List<Lesson> day, Lesson l) {
        boolean withB = false;
        for (Lesson x : day) if (!x.b.isEmpty()) withB = true;
        Lesson prev = null;
        for (Lesson x : day) {
            if (x == l) break;
            if (withB ? !x.b.isEmpty() : !x.place.isEmpty()) prev = x;
        }
        return prev;
    }

    /** '301동 118호' → '301동'(강의실 표기의 첫 덩이) */
    static String buildingPart(String place) {
        String s = place == null ? "" : place.trim();
        int i = s.indexOf(' ');
        return i < 0 ? s : s.substring(0, i);
    }

    private static final Pattern BUILDING = Pattern.compile("^([0-9]+(?:-[0-9]+)?동)(?=[ (]|$)");

    /**
     * 강의실 표기에 나오는 건물 모두(update237): '301동 118호' → '301동', 반을 두 건물로 나눈 수업 '2동 104-1호, 3동 107호' → '2동, 3동'.
     * 첫 건물만 쓰면 3동으로 갈 학생이 잘못 안다. 한 건물의 여러 강의실('61동 320, 102~107호')은 '61동'
     */
    static String buildings(String place) {
        Set<String> out = new LinkedHashSet<>();
        for (String part : (place == null ? "" : place.trim()).split(", ")) {
            Matcher m = BUILDING.matcher(part);
            if (m.find()) out.add(m.group(1));
            else if (out.isEmpty()) out.add(buildingPart(part));
        }
        return String.join(", ", out);
    }

    /**
     * 위젯을 누르면 여는 주소: 웹 앱 주소 + '#tab=mine', 학기가 있으면 '&sem=2026-2', 요일이 있으면 '&route=4'(월 0 … 일 6).
     * 화면(app.js)이 route 를 읽으면 그 학기 대표 시간표의 그 요일 동선 지도를 연다(update70 에서 프론트엔드에 요청). 읽기 전에는 내 시간표가 열린다
     */
    static String openUrl(String base, String sem, int day) {
        StringBuilder url = new StringBuilder(base);
        if (sem != null && sem.matches("\\d{4}-[12SW]")) url.append("&sem=").append(sem);
        if (day >= 0 && day < 7) url.append("&route=").append(day);
        return url.toString();
    }

    /** 열쇠·id 로 쓸 수 있는 글(화면 navOf 와 같은 꼴: 영문·숫자·'.'·'_'·'-' 64자까지) */
    static boolean safeKey(String s) {
        return s != null && s.matches("[A-Za-z0-9._-]{1,64}");
    }

    /**
     * 수업을 누르면 여는 주소(update77, 사용자 11/2: "위젯은 강의를 눌렀을 때 그 강의 정보가 뜨도록, 시간표에 저장해놓은 강의 정보가 뜨도록"):
     * '…#tab=mine&sem=2026-2&tt=<대표 시간표 id>&item=<항목 열쇠>' → 화면이 그 시간표를 내 시간표에 띄우고 그 항목 시트(저장한 분반·바꾼 시간·장소)를 연다.
     * 열쇠를 모르면(옛 자료) 내 시간표(openUrl 과 같다)
     */
    static String itemUrl(String base, String sem, String id, String key) {
        String url = openUrl(base, sem, -1);
        if (!safeKey(key)) return url;
        return url + (safeKey(id) ? "&tt=" + id : "") + "&item=" + key;
    }

    // ------------------------------------------------------------ 다음 수업 위젯의 줄(update77: 출발 시각 블록)

    /**
     * 높이 h(dp)·기기 글자 크기 f 에 들어가는 줄: {과목명 두 줄, 강의실, 블록 안 아래 줄, 시각, 작은 블록}. 머리 줄·과목명 한 줄·블록은 늘 둔다.
     * 강의실이 거짓이고 시각이 참이면 강의실 줄을 따로 둘 자리가 없는 것이라 시각과 한 줄로 쓴다(timePlace, update243. 폭 360 폰의 2×2 는 177dp 라 강의실이 안 보였다, QA 12/25).
     * under = 블록 안 아래 줄에 쓸 글이 있는지. 없으면(걷는 시간을 몰라 '10:00 시작') 그 자리를 다른 줄이 쓴다.
     * 위아래 여백 24 + 머리와 과목명 사이 0 + 블록 위 띄움 8 + 블록 안 여백 16 에, 글자 크기를 따르는 줄(머리 16, 과목명 23씩, 시각·강의실 19씩,
     * 큰 시각 38, 아래 줄 19 + 사이 2)을 더한 높이. 빼는 차례는 전과 같다: 과목명 둘째 줄 → 강의실 → 블록 안 아래 줄 → 시각.
     * 그래도 모자라면(옛 런처 2×2 의 110dp) 블록을 줄인다(시각 26, 안 여백 5): 위아래 여백이 좌우와 같은 12 로 남게(사용자 11/2: "밑 부분 패딩도 좌우랑 동일하게")
     * 머리 띠(update78, 디자인 106판)를 단 다음에도 띠 28(16·f + 12)이 그전 위 여백 12 + 머리 줄 16 자리라 기준은 그대로다.
     * 띠는 위아래 여백을 줄여서라도 16·f + 12 로 두므로(update79, 디자인 108판: bandPad) extra 는 보통 0 이다. 여백이 3 까지 줄어도 띠 글이 더 높아
     * 띠가 그보다 높아지면(아주 큰 글꼴) 그 차이(dp)만큼 기준을 올린다
     */
    static boolean[] nextRows(int h, float f, float extra, boolean under) {
        float base = 48 + (16 + 23 + 38) * f + Math.max(0, extra); // 블록 위 띄움 8 + 블록 안 여백 16 + 위아래 여백 24
        float low = under ? 2 + 19 * f : 0;
        boolean time = h >= base + 19 * f + 1;
        boolean sub = under && h >= base + low + 19 * f + 1;
        boolean place = h >= base + low + 38 * f + 1;
        boolean twoLines = h >= base + low + 61 * f + 1;
        boolean compact = h < base + 1;
        return new boolean[] { twoLines, place, sub, time, compact };
    }

    /**
     * 시각과 강의실을 한 줄로 쓴 글(update243, 차례는 update245 디자인 244판. 아이폰의 WidgetText.timePlaces 와 같다): 폭에 드는 첫째를 쓴다.
     * '11:00~11:50 25동 101-1호' → '11:00 25동 101-1호' → '25동 101-1호' → '11:00~11:50 25동' → '11:00 25동' → '25동'. 끝 시각이 없는 것은 0.85배까지 줄여서라도 둔다:
     * 블록이 '걷기 8분' 이면 시각을 말하는 줄이 여기뿐이다. 시각과 강의실 가운데 하나만 들면 강의실이다(어디로 가는지는 다른 줄에 없다). fits 는 cellPlace 와 같다
     */
    static CellPlace timePlace(String start, String end, String place, BiPredicate<String, Float> fits) {
        for (String x : new String[] { place, buildings(place) }) {
            String full = start + "~" + end + " " + x;
            if (fits.test(full, 1f)) return new CellPlace(full, 1);
            CellPlace p = shrunk(fits, start + " " + x, x);
            if (p != null) return p;
        }
        return new CellPlace(place, 1);
    }

    /** 스크린리더가 읽는 글(update243): 조각을 쉼표로 잇는다. 자리가 모자라 줄이거나 뺀 것까지 다 넣는다 */
    static String said(String... parts) {
        StringBuilder s = new StringBuilder();
        for (String x : parts) if (!x.isEmpty()) s.append(s.length() > 0 ? ", " : "").append(x);
        return s.toString();
    }

    /**
     * 머리 띠의 위아래 여백(dp, update79 디자인 108판): 띠는 16·f + 12(글자 크기 1 에서 28)로 둔다. 띠 글 한 줄(line, 기기 글꼴로 잰 dp)이 16·f 보다 높으면
     * (안드로이드 13 이상의 한글은 대체 글꼴 줄 높이라 19 안팎) 여백을 (띠 − 줄)/2 로 줄인다(글자 위아래로 보이는 틈은 그대로 8~9). 3 아래로는 줄이지 않는다
     */
    static float bandPad(float line, float f) {
        return Math.max(3, (16 * f + 12 - line) / 2);
    }

    /** 큰 줄 낱말('출발'·'걷기'·'분')의 크기 비율: 수의 반, 12sp 아래로는 내리지 않는다(update79 디자인 108판: 수가 24 아래면 낱말은 12) */
    static float wordScale(float sp) {
        return Math.max(0.5f, 12f / sp);
    }

    /**
     * 블록 큰 줄의 글자 크기(sp, update78 디자인 106판: 말줄임하지 않는다. '10:1…' 처럼 잘린 시각은 틀린 시각으로 읽힌다).
     * widthAt(sp) = 그 크기의 큰 줄 폭(낱말은 wordScale), room = 블록 안 폭(같은 단위). 32(작은 블록이면 26)가 들면 그것, 아니면 26,
     * 그래도 넘치면 0.5씩 줄여 드는 크기(적어도 12). maxSp = 높이로 정한 한도(update79 디자인 108판: 작은 블록은 블록 아래가 좌우와 같은 12 로 남는 데까지.
     * 0.5 단위로 내림, 한도가 없으면 무한): 폭으로 맞춘 크기와 둘 중 작은 쪽
     */
    static float heroSize(DoubleUnaryOperator widthAt, float room, boolean compact, float maxSp) {
        float cap = Float.isInfinite(maxSp) ? Float.MAX_VALUE : (float) Math.floor(maxSp * 2) / 2;
        for (float s : new float[] { compact ? 26 : 32, 26 }) {
            if (s <= cap && widthAt.applyAsDouble(s) <= room) return s;
        }
        for (float s = Math.min(25.5f, cap); s > 12; s -= 0.5f) {
            if (widthAt.applyAsDouble(s) <= room) return s;
        }
        return 12;
    }

    /**
     * 블록 아래 줄에서 보일 것 {아래 글, 지각}(update78): 둘이 폭 room 에 들면 둘 다, 넘치면 아래 글('25동에서')을 빼고 '5분 지각'만,
     * 그것도 넘치면(지각이 없으면 아래 글이 넘치면) 줄째 뺀다. sub·late = 잰 폭(없으면 0), gap = 둘 사이
     */
    static boolean[] heroLine(float sub, float late, float gap, float room) {
        if (sub > 0 && late > 0 && sub + gap + late <= room) return new boolean[] { true, true };
        if (late > 0) return new boolean[] { false, late <= room };
        return new boolean[] { sub > 0 && sub <= room, false };
    }

    /** 한 줄에서 조각을 띄우는 자리: 글자 12 에서 8쯤(디자인 214판. 위젯에는 가운뎃점을 쓰지 않는다, update220) */
    static final String GAP = "\u2002 ";

    /**
     * 오늘 수업 행에서 강의실 place 뒤에 오는 글: '10:18 출발', '걷기 12분'. 수가 든 덩이는 말줄임으로 잘리지 않고 '걷기 n분' → '10:18 출발' 차례로 통째로 빠진다(update78, 디자인 106판).
     * 폭을 재지 않고 줄바꿈으로 뺀다(update240): 덩이 안에서는 줄을 못 바꾸게 잇고(Wrap.text, U+00A0) 한 줄만 보이는 칸(r_more)에 넣으면, 안 드는 덩이는 보이지 않는 다음 줄로 밀린다.
     * 맨 앞에서도 줄이 바뀔 수 있어(GAP, 강의실이 없으면 U+200B) 첫 덩이가 안 들면 아무것도 안 보인다. 전에는 런처가 알려 준 폭에 맞춰 뺐는데, 그 폭이 실제보다 몇 dp 넓어서
     * '걷기 12분' 이 '걷기 1…' 로 잘렸다(QA 12/24)
     */
    static String rowMore(String place, String... chunks) {
        StringBuilder s = new StringBuilder();
        for (String x : chunks) {
            if (!x.isEmpty()) s.append(s.length() > 0 || !place.isEmpty() ? GAP : "\u200B").append(Wrap.text(x).replace(' ', '\u00A0'));
        }
        return s.toString();
    }

    /** 긴 것부터 늘어놓은 글 가운데 폭에 드는(fits) 첫째. 다 안 들면 맨 끝의 가장 짧은 것(update210) */
    static String firstFit(Predicate<String> fits, String... texts) {
        for (String x : texts) if (fits.test(x)) return x;
        return texts[texts.length - 1];
    }

    /** 한 줄에 쓰는 강의실(이나 시각과 강의실): 글과 글자 배율 */
    static final class CellPlace {
        final String text;
        final float scale;

        CellPlace(String text, float scale) {
            this.text = text;
            this.scale = scale;
        }
    }

    /**
     * 한 줄에 쓰는 강의실(주간 격자의 칸 update210, 디자인 207판. 다음 수업과 오늘 수업 update239. 아이폰 위젯의 WeekCell, PlaceLine 과 같다): 폭에 넘치면 글자를 0.85배까지 줄이고, 그래도 넘치면 '26동' 처럼 건물만 쓴다(buildings).
     * 호가 … 로 잘리면 다른 호로 읽힌다. 건물도 안 들면(띄어쓰기 없이 긴 장소) 그대로 돌려주고 그리는 쪽이 끝을 줄인다.
     * fits(글, 배율) = 그 배율로 쓴 글이 폭에 드는지(글자 폭은 크기에 꼭 비례하지 않아 배율마다 잰다)
     */
    static CellPlace cellPlace(String place, BiPredicate<String, Float> fits) {
        CellPlace p = shrunk(fits, place, buildings(place));
        return p != null ? p : new CellPlace(place, 1);
    }

    /** 늘어놓은 글 가운데 0.85배까지 줄여 폭에 드는 첫째. 없으면 null */
    private static CellPlace shrunk(BiPredicate<String, Float> fits, String... texts) {
        for (String x : texts) {
            for (float s : new float[] { 1, 0.95f, 0.9f, 0.85f }) if (fits.test(x, s)) return new CellPlace(x, s);
        }
        return null;
    }

    /**
     * 동선 지도 위젯의 출처 글(update260, QA 12/26). 뒤쪽 '© OpenStreetMap' 이 잘리면 안 된다(지도에는 출처를 늘 다 쓴다, 법무): 두 출처를 한 줄에 쓰되 글자를 키운 폰에서는
     * 폭에 드는 크기까지 줄인다. 글자 크기 1 의 크기(배율 least) 아래로는 안 줄이고, 그래도 넘치면 앱의 좁은 지도처럼 그 크기로 두 줄에 나눠 쓴다. fits 는 cellPlace 와 같다
     */
    static CellPlace mapSource(String text, float least, BiPredicate<String, Float> fits) {
        for (float s = 1; s > least; s -= 0.05f) if (fits.test(text, s)) return new CellPlace(text, s);
        return new CellPlace(fits.test(text, least) ? text : text.replace("\u2002 ", "\n"), least);
    }

    /** 큰 줄 글에서 크게 쓸 수(시각 '10:18' 이나 걷는 분 '8')의 [처음, 끝). 없으면 null: 글 전체를 크게 */
    static int[] bigPart(String text, String number) {
        if (text == null || number == null || number.isEmpty()) return null;
        int i = text.indexOf(number);
        return i < 0 ? null : new int[] { i, i + number.length() };
    }

    // ------------------------------------------------------------ 주간 시간표 격자의 자리(그림과 누르는 칸이 같은 셈을 쓴다, update77)

    /** 주간 격자의 칸 자리. unit = 1dp 가 몇 단위인지(그림은 화소, 누르는 칸은 dp 라 1), font = 격자 글자 배율(weekFont) */
    static final class WeekGrid {
        final int days;
        final int[] hours;
        final float head;
        final float gutter;
        final float colW;
        final float hourH;
        final float gap;

        /** hours = 보일 시각(WeekRows.hours) */
        WeekGrid(Term t, int[] hours, float width, float height, float unit, float font) {
            days = dayCount(t);
            this.hours = hours;
            head = 16 * unit * font;
            gutter = 16 * unit * font;
            colW = (width - gutter) / days;
            hourH = (height - head) / (hours[1] - hours[0]);
            gap = 1.5f * unit;
        }

        /** 그 분(자정부터)의 높이: 칸의 위·아래, 지금 줄(update98) */
        float y(int minute) {
            return head + (minute / 60f - hours[0]) * hourH;
        }

        /** 그 요일(day) 수업 하나의 칸 {왼쪽, 위, 오른쪽, 아래}. lane·lanes 는 laneOf 의 값(겹치면 나란히) */
        float[] box(int day, Lesson l, int lane, int lanes) {
            float x0 = gutter + day * colW, laneW = colW / lanes;
            return new float[] { x0 + lane * laneW + gap, y(l.start) + gap / 2, x0 + (lane + 1) * laneW - gap, y(l.end) - gap / 2 };
        }
    }

    /** 격자 글자 배율: 기기 글자 크기를 따르되 칸이 작아 0.85~1.3 배 */
    static float weekFont(float fontScale) {
        return Math.min(Math.max(fontScale, 0.85f), 1.3f);
    }

    /**
     * 격자 바로 아래에 시간이 정해지지 않은 강의를 한 줄씩 두는 자리(update277, 디자인 12/27. 앱의 시간표와 같은 꼴이고 아이폰의 WeekRows 와 같다). dp 로, 격자의 위에서부터 잰다.
     * room = 줄이 없을 때의 격자 높이, foot = 그 아래 여백(안드로이드 10, 아이폰 12), font = weekFont.
     * 격자와 첫 줄 사이는 2, 줄 높이는 20(글자 배율을 따른다). 줄이 있으면 아래 여백을 6 줄여서, 한 줄이면 격자가 16 만 낮아진다.
     * 줄은 한 시간이 24.5(글자 배율을 따른다) 보다 낮아지지 않는 만큼만 둔다: 75분 칸에 과목명과 강의실이 남는 높이다. 그래도 한 줄은 둔다.
     * 그 한 시간은 수업이 있는 시간(적어도 네 시간)만 보일 때의 높이다: 줄이 먼저이고, 빈 시간은 남은 격자에 보일 시각(hours)을 정할 때 뺀다(디자인 296판).
     * 시간이 정해진 수업이 없으면 잃을 칸이 없어 9~18시 격자의 한 시간을 12 까지 낮춘다
     */
    static final class WeekRows {
        final int shown; // 보이는 줄 수
        final int more; // 못 보인 강의 수: 마지막 줄 끝의 '외 n개'
        final float grid; // 격자 높이
        final float row; // 줄 높이
        final float full; // 그림 높이: 줄이 있으면 위젯의 아래 끝까지(남은 여백도 마지막 줄을 누르는 자리다), 없으면 격자 높이
        final int[] hours; // 격자에 보일 시각. 그림과 누르는 칸이 이것을 같이 쓴다: 따로 셈하면 화소로 반올림한 높이 때문에 어긋날 수 있다

        WeekRows(Term t, float room, float foot, float font) {
            int n = t.untimedItems.size(), k = n, days = dayCount(t);
            int[] at = taught(t, days);
            float least = 16 * font + (at == null ? 9 * 12 : Math.max(4, at[1] - at[0]) * 24.5f) * font;
            row = 20 * font;
            while (k > 1 && room + 6 - 2 - k * row < least) k--;
            shown = k;
            more = n - k;
            grid = k == 0 ? room : room + 6 - 2 - k * row;
            full = k == 0 ? room : room + foot;
            hours = shownHours(t, days, grid, font);
        }

        /** 줄 i 의 위 */
        float top(int i) {
            return grid + 2 + i * row;
        }

        /** 줄 i 를 누르는 자리 {위, 아래}: 격자의 아래 끝에서 위젯의 아래 끝까지를 줄끼리 나눈다 */
        float[] hit(int i) {
            return new float[] { i == 0 ? grid : top(i), i == shown - 1 ? full : top(i + 1) };
        }
    }

    /** 칸에 과목명 한 줄과 강의실 한 줄을 두는 높이(글자 배율 1): 9.5 와 8.5 의 줄(1.2배)과 그 사이 1.5 */
    private static final float CELL_TWO = 9.5f * 1.2f + 1.5f + 8.5f * 1.2f;

    /**
     * 주간 격자의 칸(높이 h dp, 글자 배율 f)에 드는 글의 줄 수(과목명과 강의실을 합쳐서). 한 줄도 안 들면 0.
     * 두 줄이 위아래 여백 3 때문에만 안 들면 여백을 줄여(cellPad) 두 줄로 둔다(update277, 디자인 12/27: 앱의 칸과 같다. 21시까지 수업이 있으면 75분 칸에서 강의실이 빠졌다)
     */
    static int cellLines(float h, float f) {
        float line = 9.5f * f * 1.2f;
        int n = h - 6 < 9.5f * f * 0.9f ? 0 : Math.max(1, (int) ((h - 6) / line));
        return n < 2 && h - 2 >= CELL_TWO * f ? 2 : n;
    }

    /** 그 칸 글의 위아래 여백(dp): 3, 두 줄을 두려고 줄이면 1 까지 */
    static float cellPad(float h, float f) {
        return cellLines(h, f) == 2 ? Math.min(3, Math.max(1, (h - CELL_TWO * f) / 2)) : 3;
    }

    // ------------------------------------------------------------ 동선 지도 위젯(update71)

    /** 걷는 구간 하나: from → to(건물 id). num = 도착하는 수업의 그날 차례(1…, 앱 동선 지도의 핀 번호와 같다), 돌아가는 길은 0 */
    static final class Leg {
        final String from;
        final String to;
        final int num;

        Leg(String from, String to, int num) {
            this.from = from;
            this.to = to;
            this.num = num;
        }
    }

    /**
     * 그날 걷는 구간(engine.evaluate·앱 동선 지도와 같은 차례): 출발 지점 → 첫 위치 확정 수업 → … → 마지막 위치 확정 수업 → 출발 지점.
     * 강의실 미정 수업은 자리를 옮기지 않지만 번호는 센다. 같은 건물 안에서는 걷지 않으니 빼고, 출발 지점을 모르면 그 두 구간을 뺀다
     */
    static List<Leg> legs(List<Lesson> day, String home) {
        List<Leg> out = new ArrayList<>();
        String at = home == null ? "" : home;
        for (int i = 0; i < day.size(); i++) {
            Lesson l = day.get(i);
            if (l.b.isEmpty()) continue;
            if (!at.isEmpty() && !at.equals(l.b)) out.add(new Leg(at, l.b, i + 1));
            at = l.b;
        }
        if (home != null && !home.isEmpty() && !at.isEmpty() && !at.equals(home)) out.add(new Leg(at, home, 0));
        return out;
    }

    /** 핀 하나: 건물과 그 건물의 수업 번호들(같은 건물의 수업은 '2, 3' 처럼 한 핀. 앱 동선 지도는 '2·3'). 출발 지점과 같은 건물이면 빼고 집 핀만 */
    static final class Stop {
        final String b;
        final List<Integer> nums = new ArrayList<>();

        Stop(String b) {
            this.b = b;
        }

        String label() {
            StringBuilder s = new StringBuilder();
            for (int n : nums) s.append(s.length() == 0 ? "" : ", ").append(n);
            return s.toString();
        }
    }

    static List<Stop> stops(List<Lesson> day, String home) {
        List<Stop> out = new ArrayList<>();
        for (int i = 0; i < day.size(); i++) {
            Lesson l = day.get(i);
            if (l.b.isEmpty() || l.b.equals(home)) continue;
            Stop s = null;
            for (Stop x : out) if (x.b.equals(l.b)) s = x;
            if (s == null) out.add(s = new Stop(l.b));
            s.nums.add(i + 1);
        }
        return out;
    }

    /** 그날 걷는 분 합(가는 길 + 돌아가는 길, 앱 결과의 하루 걷기와 같다). 하나라도 모르면 -1 */
    static int dayWalk(List<Lesson> day) {
        int sum = 0;
        boolean any = false;
        for (Lesson l : day) {
            if (l.b.isEmpty()) continue;
            if (l.walk < 0) return -1;
            sum += l.walk;
            any = true;
            if (l.back >= 0) sum += l.back;
        }
        return any ? sum : -1;
    }

    // ------------------------------------------------------------ 그리기에 쓰는 셈(화면 코드 없이 시험한다)

    /**
     * 오늘 수업에 행 k 개(1부터)를 둘 때 보일 행 [첫, 끝): 아직 안 끝난 수업부터 k 개(그래도 남으면 그 아래에 '외 n개' 한 줄이 붙는다), 자리가 남으면 앞의 끝난 수업으로 채운다.
     * 다 끝났으면 마지막 k 개(흐리게). 몇 개를 둘지는 높이가 정한다(rowsNeed, tallest)
     */
    static int[] rowsToShow(List<Lesson> lessons, int min, int k) {
        int n = lessons.size(), first = 0;
        while (first < n && lessons.get(first).end <= min) first++;
        return n - first > k ? new int[] { first, first + k } : new int[] { Math.max(0, n - k), n };
    }

    /** 그 행들(pick)을 두면 드는 높이: 바탕 base 에 행마다의 높이 rows, 뒤에 남은 수업이 있으면 '외 n개' 줄 more 까지(update240) */
    static float rowsNeed(float[] rows, int[] pick, float base, float more) {
        float h = base + (pick[1] < rows.length ? more : 0);
        for (int i = pick[0]; i < pick[1]; i++) h += rows[i];
        return h;
    }

    /** 높이 room 에 드는 마지막 것의 차례(needs 는 행이 적은 것부터). 다 안 들면 맨 앞 */
    static int tallest(float[] needs, float room) {
        for (int i = needs.length - 1; i > 0; i--) if (needs[i] <= room) return i;
        return 0;
    }

    /** 보일 요일 수: 월~금, 토·일은 수업이 있을 때만 */
    static int dayCount(Term t) {
        if (!t.days.get(6).isEmpty()) return 7;
        if (!t.days.get(5).isEmpty()) return 6;
        return 5;
    }

    /** 수업이 있는 시각 {첫 수업이 시작하는 시(내림), 마지막 수업이 끝나는 시(올림), 가장 짧은 수업의 분}. 시간이 정해진 수업이 없으면 null */
    static int[] taught(Term t, int days) {
        int lo = 24 * 60, hi = 0, least = 24 * 60;
        for (int d = 0; d < days; d++) {
            for (Lesson l : t.days.get(d)) {
                lo = Math.min(lo, l.start);
                hi = Math.max(hi, l.end);
                least = Math.min(least, l.end - l.start);
            }
        }
        return hi == 0 ? null : new int[] { lo / 60, (hi + 59) / 60, least };
    }

    /**
     * 보일 시각 [시작 시, 끝 시): 앱의 내 시간표처럼 9~18시이고, 더 이르거나 늦은 수업이 있으면 정시까지 넓힌다(update296).
     * 전에는 수업이 있는 시간만(적어도 네 시간) 보여서, 9~12시 수업뿐인 겨울학기가 하루 종일처럼 보였다(사용자 12/31).
     * 낮은 위젯에서는 여기서 빈 시간을 뺀다(shownHours)
     */
    static int[] hours(Term t, int days) {
        int[] at = taught(t, days);
        return at == null ? new int[] { 9, 18 } : new int[] { Math.min(9, at[0]), Math.max(18, at[1]) };
    }

    /**
     * 높이 height(dp) 인 격자에 보일 시각(디자인 296판): hours 에서 시작해, 가장 짧은 수업(75분보다 짧으면 75분)의 칸에 글이 세 줄(과목명 두 줄과 강의실)보다 적게 드는 동안
     * 수업이 없는 끝을 한 시간씩 뺀다. 저녁을 먼저 빼고 그다음이 아침이다. 수업이 있는 시간은 빼지 않고, 네 시간보다 줄이지 않는다.
     * 늘 9~18시이면 낮은 위젯에서 글이 많이 잘린다(2학기 시간표 500개에서 강의실이 빠진 칸이 320×250 에서 18% 에서 53% 로, 디자인 1/1)
     */
    static int[] shownHours(Term t, int days, float height, float font) {
        int[] h = hours(t, days), at = taught(t, days);
        if (at == null) return h;
        while (h[1] - h[0] > 4 && cellLines(Math.max(75, at[2]) / 60f * (height - 16 * font) / (h[1] - h[0]) - 1.5f, font) < 3) {
            if (h[1] > at[1]) h[1]--;
            else if (h[0] < at[0]) h[0]++;
            else break;
        }
        return h;
    }

    /** 겹치는 수업은 나란히: lane[i] = 몇째 줄, lanes[i] = 그 무리의 줄 수 */
    static void laneOf(List<Lesson> list, int[] lane, int[] lanes) {
        int n = list.size(), i = 0;
        while (i < n) {
            int j = i, end = list.get(i).end;
            List<Integer> ends = new ArrayList<>();
            while (j < n && (j == i || list.get(j).start < end)) { // 시작 차례라 겹치는 무리는 이어진다
                Lesson l = list.get(j);
                int k = 0;
                while (k < ends.size() && ends.get(k) > l.start) k++;
                if (k == ends.size()) ends.add(l.end);
                else ends.set(k, l.end);
                lane[j] = k;
                end = Math.max(end, l.end);
                j++;
            }
            for (int x = i; x < j; x++) lanes[x] = ends.size();
            i = j;
        }
    }

    /** 09:05 */
    static String hm(int minutes) {
        return String.format(java.util.Locale.ROOT, "%02d:%02d", minutes / 60, minutes % 60);
    }

    /** 과목명 끝의 짧은 번호(숫자 한두 자리, II 같은 로마 숫자, 영문 한 글자). web/js/app.js 의 TAIL_NO 와 같다 */
    private static final Pattern TAIL_NO = Pattern.compile("^(.*\\S) (\\d{1,2}|[IVX]{1,4}|[\\u2160-\\u216B]|[A-Za-z])$");

    /**
     * 끝 번호를 앞 낱말에 붙인 글(디자인 89판 '홈 화면 위젯', 앱 화면의 glueTail 과 같다): `대학 글쓰기 1` 이 `대학 글쓰기` / `1` 로 끊기지 않게
     * 앞 낱말과 번호 사이를 줄을 바꾸지 않는 띄어쓰기(U+00A0)로 바꾼다. 둘이 한 줄에 안 들어가면(fits 가 false) 그대로 둔다:
     * 붙이면 둘이 다음 줄로 넘어간 뒤 거기서도 넘쳐 낱말 안에서 끊긴다. fits(앞 낱말 + " " + 번호) → 한 줄 폭에 드는지
     */
    static String glueTail(String text, Predicate<String> fits) {
        String s = text == null ? "" : text;
        Matcher m = TAIL_NO.matcher(s);
        if (!m.matches()) return s;
        String[] words = m.group(1).split("\\s+");
        return fits.test(words[words.length - 1] + " " + m.group(2)) ? m.group(1) + " " + m.group(2) : s;
    }
}
