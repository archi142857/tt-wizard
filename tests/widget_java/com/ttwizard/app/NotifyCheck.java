package com.ttwizard.app;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.List;
import java.util.Random;
import java.util.TimeZone;

/**
 * tests/test_notify.py 가 부른다: 화면이 만든 위젯 자료로 폰 알림(update109)의 수업 알림(ClassAlerts)과 편람 알림(BookNews)을 정한 시각마다 셈해 JSON 으로 찍는다.
 *   java -cp <out> com.ttwizard.app.NotifyCheck <위젯 자료.json> <학사 일정이 든 위젯 자료.json>
 */
public final class NotifyCheck {

    private static final TimeZone SEOUL = TimeZone.getTimeZone("Asia/Seoul");

    private static Calendar at(int y, int m, int d, int hh, int mm) {
        Calendar c = Calendar.getInstance(SEOUL);
        c.clear();
        c.set(y, m - 1, d, hh, mm, 0);
        return c;
    }

    private static String q(String s) {
        if (s == null) return "null";
        StringBuilder out = new StringBuilder("\"");
        for (char ch : s.toCharArray()) {
            if (ch == '"' || ch == '\\') out.append('\\').append(ch);
            else if (ch < 0x20) out.append(String.format("\\u%04x", (int) ch));
            else out.append(ch);
        }
        return out.append('"').toString();
    }

    private static String when(long ms) {
        Calendar c = Calendar.getInstance(SEOUL);
        c.setTimeInMillis(ms);
        return String.format("%04d-%02d-%02d %02d:%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH),
            c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE));
    }

    private static String alerts(List<ClassAlerts.Alert> list) {
        List<String> out = new ArrayList<>();
        for (ClassAlerts.Alert a : list) {
            out.add("{\"at\":" + q(when(a.at)) + ",\"depart\":" + q(when(a.depart)) + ",\"head\":" + q(a.head) + ",\"title\":" + q(a.title) + ",\"line\":" + q(a.line) + ",\"text\":" + q(a.text)
                + ",\"url\":" + q(a.url) + "}");
        }
        return "[" + String.join(",", out) + "]";
    }

    private static String notes(BookNews.Result r) {
        if (r == null) return "null";
        List<String> out = new ArrayList<>();
        for (BookNews.Note n : r.notes) out.add("{\"title\":" + q(n.title) + ",\"line\":" + q(n.line) + ",\"text\":" + q(n.text) + ",\"url\":" + q(n.url) + "}");
        List<String> terms = new ArrayList<>();
        for (String t : r.terms) terms.add(q(t));
        return "{\"notes\":[" + String.join(",", out) + "],\"seen\":" + q(r.seen) + ",\"terms\":[" + String.join(",", terms) + "]}";
    }

    /** first 부터 end 까지의 창에서 시스템이 울리는 때(분): 안드로이드 12 부터(lazy)는 다른 앱의 알람(others)에 얹어, 없으면 창 끝에. 그 앞은 창이 시작할 때 */
    private static double ring(boolean lazy, List<Double> others, double first, double end) {
        if (!lazy || end <= first) return first;
        for (double t : others) if (t >= first && t <= end) return t;
        return end;
    }

    /**
     * 알람 장치 흉내(update208): ClassAlerts.wake 대로 걸면 알릴 때에서 몇 분 벗어나 알리고 몇 번 깨는지. 시스템의 규칙은 알려진 것을 옮겼고 실제 폰은 QA 가 본다.
     *   gap   다른 앱의 알람이 평균 몇 분마다 오는지(0 이면 없음)
     *   doze  깊은 잠: 창 알람은 오지 않고, 깊이 잠들어도 울리는 알람은 9분에 한 번까지
     *   bucket 대기 버킷: 작업 중 20(이 앱의 알람을 한 시간에 열 번 울려 준다), 자주 30(두 번), 드물게 40(한 번), 제한 45(하루에 한 번)
     * @return [가장 이른 것, 가장 늦은 것, 가장 많이 깬 수]. 못 알리면 늦은 것이 999
     */
    private static String simulate(boolean lazy, boolean doze, int bucket, double gap) {
        int quota = bucket <= 20 ? 10 : bucket == 30 ? 2 : 1, span = bucket > 40 ? 24 * 60 : 60;
        Random random = new Random(7);
        double early = 999, late = -999;
        int most = 0;
        double[] far = { 1, 4, 12, 40, 130, 300, 900, 4000 }; // 건 때부터 알릴 때까지(분)
        for (int run = 0; run < 1600; run++) {
            double at = far[run % far.length], now = 0, posted = 999, lastIdle = -99;
            List<Double> others = new ArrayList<>(), rings = new ArrayList<>();
            for (double t = 0; gap > 0 && t < at + 120;) {
                t -= Math.log(1 - random.nextDouble()) * gap;
                others.add(t);
            }
            for (int step = 0; step < 60 && posted == 999; step++) {
                long[] w = ClassAlerts.wake(Math.round(now * 60_000), Math.round(at * 60_000), bucket, false);
                double free = rings.size() < quota ? 0 : rings.get(rings.size() - quota) + span; // 몫이 되돌아오는 때
                double start = w[0] / 60_000.0, end = start + Math.min(60, 0.75 * Math.max(0, start - now));
                double t = ring(lazy, others, Math.max(Math.max(now, start), Math.max(free, doze ? lastIdle + 9 : 0)), end);
                boolean idle = true;
                if (!doze) {
                    start = w[1] / 60_000.0;
                    end = start + Math.max(w[2] / 60_000.0, Math.min(10, 0.75 * Math.max(0, start - now)));
                    double u = ring(lazy, others, Math.max(Math.max(now, start), free), end);
                    idle = t <= u;
                    t = Math.min(t, u);
                }
                now = t;
                rings.add(t);
                if (idle) lastIdle = t;
                if (at <= now + ClassAlerts.EARLY_MIN) posted = now - at;
            }
            early = Math.min(early, posted);
            late = Math.max(late, posted);
            most = Math.max(most, rings.size());
        }
        return "[" + Math.round(early * 10) / 10.0 + "," + Math.round(late * 10) / 10.0 + "," + most + "]";
    }

    public static void main(String[] args) throws Exception {
        TimeZone.setDefault(SEOUL);
        WidgetData d = WidgetData.parse(new String(Files.readAllBytes(Paths.get(args[0])), StandardCharsets.UTF_8));
        WidgetData dated = WidgetData.parse(new String(Files.readAllBytes(Paths.get(args[1])), StandardCharsets.UTF_8)); // 10/26 은 쉬고 12/14 종강
        Calendar mon8 = at(2026, 10, 26, 8, 0);
        StringBuilder o = new StringBuilder("{");
        o.append("\"leads\":").append(Arrays.toString(ClassAlerts.LEADS)).append(",\"lead7\":").append(ClassAlerts.lead(7));
        o.append(",\"monMorning\":").append(alerts(ClassAlerts.next(d, 10, mon8, mon8.getTimeInMillis())));
        o.append(",\"afterFirst\":").append(alerts(ClassAlerts.next(d, 10, at(2026, 10, 26, 9, 9), at(2026, 10, 26, 9, 8).getTimeInMillis())));
        o.append(",\"dueLate\":").append(alerts(ClassAlerts.due(d, 10, at(2026, 10, 26, 10, 36), at(2026, 10, 26, 9, 9).getTimeInMillis())));
        o.append(",\"dueEarly\":").append(alerts(ClassAlerts.due(d, 10, at(2026, 10, 26, 10, 30), at(2026, 10, 26, 9, 9).getTimeInMillis())));
        o.append(",\"tooEarly\":").append(alerts(ClassAlerts.due(d, 10, at(2026, 10, 26, 10, 29), at(2026, 10, 26, 9, 9).getTimeInMillis())));
        o.append(",\"dueStale\":").append(alerts(ClassAlerts.due(d, 10, at(2026, 10, 26, 10, 55), at(2026, 10, 26, 9, 9).getTimeInMillis())));
        o.append(",\"holiday\":").append(alerts(ClassAlerts.next(dated, 10, mon8, mon8.getTimeInMillis())));
        Calendar after = at(2026, 12, 15, 8, 0); // 화요일: 어림 기간(12/21 까지)이면 수요일 수업이 남는다
        o.append(",\"termOver\":").append(alerts(ClassAlerts.next(dated, 10, after, after.getTimeInMillis())));
        o.append(",\"rough\":").append(alerts(ClassAlerts.next(d, 10, after, after.getTimeInMillis())));
        o.append(",\"leadZero\":").append(alerts(ClassAlerts.next(d, 0, mon8, mon8.getTimeInMillis())));
        Calendar tue = at(2027, 3, 2, 8, 0);
        Calendar vacation = at(2027, 1, 5, 12, 0); // 방학: 다음 학기 시간표를 짜 뒀으면 여러 주 뒤의 첫 수업을 찾는다
        o.append(",\"vacation\":").append(alerts(ClassAlerts.next(d, 10, vacation, vacation.getTimeInMillis())));
        o.append(",\"noRoom\":").append(alerts(ClassAlerts.next(d, 15, tue, tue.getTimeInMillis())));
        // 알람을 거는 때(update208): {깊이 잠들어도 울리는 알람의 시작, 창 알람의 시작, 창 길이}를 알릴 때에서 잰 분으로. 남은 분과 대기 버킷:
        // 먼 것, 70분 남음, 7분 남음, 빠듯할 때(자주) 둘, 하루에 한 번뿐일 때(제한) 둘, 일주일 넘게 남은 것, 일주일 안
        double[][] wakes = { { 600, 10 }, { 70, 10 }, { 7, 10 }, { 600, 30 }, { 70, 30 }, { 600, 45 }, { 70, 45 }, { 8 * 1440, 10 }, { 6 * 1440, 10 } };
        o.append(",\"wake\":[");
        for (int i = 0; i < wakes.length; i++) {
            long[] w = ClassAlerts.wake(0, Math.round(wakes[i][0] * 60_000), (int) wakes[i][1], false);
            o.append(i == 0 ? "" : ",").append("[").append(w[0] / 60_000.0 - wakes[i][0]).append(",").append(w[1] / 60_000.0 - wakes[i][0]).append(",").append(w[2] / 60_000.0).append("]");
        }
        // 정확한 알람을 걸 수 있는 폰(update212): 남은 시간과 대기 버킷에 상관없이 제때 하나, 1분 뒤에 받침 하나
        o.append("],\"exact\":[");
        for (int i = 0; i < wakes.length; i++) {
            long at = Math.round(wakes[i][0] * 60_000);
            long[] w = ClassAlerts.wake(0, at, (int) wakes[i][1], true);
            o.append(i == 0 ? "" : ",").append(Arrays.toString(new long[] { w[0] - at, w[1] - at, w[2] }));
        }
        // 흉내: 깨어 있는 폰(안드로이드 12 부터, 그 앞), 깊이 잠든 폰, 오래 안 연 앱(한 시간에 두 번, 한 번, 하루에 한 번)
        o.append("],\"sim\":{");
        double[] gaps = { 0, 2, 10, 45 };
        for (int i = 0; i < gaps.length; i++) {
            o.append(i == 0 ? "" : ",").append("\"").append((int) gaps[i]).append("\":{\"awake\":").append(simulate(true, false, 20, gaps[i]))
                .append(",\"old\":").append(simulate(false, false, 20, gaps[i])).append(",\"doze\":").append(simulate(true, true, 20, gaps[i]))
                .append(",\"frequent\":").append(simulate(true, false, 30, gaps[i])).append(",\"rare\":").append(simulate(true, false, 40, gaps[i]))
                .append(",\"rareOld\":").append(simulate(false, false, 40, gaps[i])).append(",\"restricted\":").append(simulate(true, false, 45, gaps[i])).append("}");
        }
        // 편람을 볼 때가 수업 알림(11/23 월요일 9시)의 몫을 먼저 쓰겠으면 뒤로: 자주(미루지 않음), 드물게(앞 한 시간), 제한(앞 이틀)
        long nine = at(2026, 11, 23, 9, 0).getTimeInMillis();
        int[][] checks = { { 23, 8, 0 }, { 23, 6, 50 }, { 23, 9, 10 }, { 23, 18, 30 }, { 22, 18, 30 }, { 21, 18, 30 }, { 20, 18, 30 } };
        o.append("},\"clear\":{");
        for (int bucket = 30; bucket <= 45; bucket += bucket == 40 ? 5 : 10) {
            o.append(bucket == 30 ? "" : ",").append("\"").append(bucket).append("\":[");
            for (int i = 0; i < checks.length; i++) {
                long check = at(2026, 11, checks[i][0], checks[i][1], checks[i][2]).getTimeInMillis();
                o.append(i == 0 ? "" : ",").append(q(when(ClassAlerts.clear(check, nine, bucket)).substring(8)));
            }
            o.append("]");
        }
        o.append("}");
        // 편람 알림
        List<BookNews.Watch> w = BookNews.watches(d);
        List<String> ws = new ArrayList<>();
        for (BookNews.Watch x : w) ws.add(q(x.sem + "|" + x.key + "|" + x.name));
        o.append(",\"watch\":[").append(String.join(",", ws)).append("]");
        String writing = "", stats = ""; // 항목 열쇠는 위젯 자료를 만들 때마다 달라서 이름으로 찾는다
        for (BookNews.Watch x : w) {
            if (x.name.equals("대학 글쓰기 1")) writing = x.key;
            if (x.name.equals("통계학")) stats = x.key;
        }
        String base = "{\"v\":1,\"terms\":[{\"id\":\"2027-1\",\"name\":\"2027년 1학기\"},{\"id\":\"2026-2\",\"name\":\"2026년 2학기\"}],"
            + "\"changes\":[{\"id\":\"2026-11-13_0008\",\"term\":\"2026-2\",\"basis\":\"수강편람 11월 13일 00:08 기준\",\"sections\":{\"" + writing + "\":{\"what\":\"시간\",\"now\":\"월 10:00–11:15\",\"was\":\"월 11:00–12:15\"}}}]}";
        BookNews.Result first = BookNews.check(base, w, null, null);
        o.append(",\"first\":").append(notes(first));
        String one = "{\"v\":1,\"terms\":[{\"id\":\"2027-S\",\"name\":\"2027년 여름학기\"},{\"id\":\"2027-1\",\"name\":\"2027년 1학기\"},{\"id\":\"2026-2\",\"name\":\"2026년 2학기\"}],"
            + "\"changes\":[{\"id\":\"2026-11-13_0008\",\"term\":\"2026-2\",\"basis\":\"수강편람 11월 13일 00:08 기준\",\"sections\":{\"" + writing + "\":{\"what\":\"시간\",\"now\":\"월 10:00–11:15\",\"was\":\"월 11:00–12:15\"}}},"
            + "{\"id\":\"2026-11-20_0900\",\"term\":\"2026-2\",\"basis\":\"수강편람 11월 20일 09:00 기준\",\"sections\":{\"" + writing + "\":{\"what\":\"강의실\",\"now\":\"C동 101호\",\"was\":\"B동 303호\"},\"남의-001\":{\"what\":\"빠짐\"}}}]}";
        o.append(",\"one\":").append(notes(BookNews.check(one, w, first.seen, first.terms)));
        String many = "{\"v\":1,\"terms\":[{\"id\":\"2027-1\",\"name\":\"2027년 1학기\"},{\"id\":\"2026-2\",\"name\":\"2026년 2학기\"}],"
            + "\"changes\":[{\"id\":\"2026-11-21_1000\",\"term\":\"2026-2\",\"basis\":\"수강편람 11월 21일 10:00 기준\",\"sections\":{\"" + writing + "\":{\"what\":\"시간과 강의실\",\"now\":\"화 10:00–11:15 C동 101호\",\"was\":\"월 11:00–12:15 B동 303호\"}}},"
            + "{\"id\":\"2026-11-22_1000\",\"term\":\"2026-2\",\"basis\":\"수강편람 11월 22일 10:00 기준\",\"sections\":{\"" + stats + "\":{\"what\":\"빠짐\"}}}]}";
        o.append(",\"many\":").append(notes(BookNews.check(many, w, "2026-11-20_0900", first.terms)));
        String gone = "{\"v\":1,\"terms\":[],\"changes\":[{\"id\":\"2026-11-23_1000\",\"term\":\"2026-2\",\"basis\":\"수강편람 11월 23일 10:00 기준\",\"sections\":{\"" + stats + "\":{\"what\":\"빠짐\"}}}]}";
        o.append(",\"gone\":").append(notes(BookNews.check(gone, w, "2026-11-22_1000", first.terms)));
        o.append(",\"bad\":").append(notes(BookNews.check("{not json", w, "x", first.terms)));
        // 디자인 129판: 걷는 시간을 모르는 수업의 글(강의실, 없으면 '강의실 미정'), 편람 알림의 처음 값(11/15 부터, update119)·밤 시간·받아 보는 때
        List<WidgetData.Lesson> none0 = new ArrayList<>();
        o.append(",\"unknownWalk\":[").append(q(ClassAlerts.textOf(none0, new WidgetData.Lesson("유전학", "83동 201호", "req", 630, 705, 0, -1, true, 0))))
            .append(",").append(q(ClassAlerts.textOf(none0, new WidgetData.Lesson("유전학", "", "req", 630, 705, 0, -1, true, 0)))).append("]");
        // 수업 알림의 접힌 제목|펼친 제목|접힌 글|펼친 글(update220, update223): 그날 첫 수업, 앞 수업에서, 지각, 강의실 글이 없음, 걷는 시간을 모름
        List<WidgetData.Lesson> day0 = new ArrayList<>();
        day0.add(new WidgetData.Lesson("통계학", "25동 102호", "req", 540, 615, 0, 9, true, 0));
        day0.add(new WidgetData.Lesson("유전학", "83동 201호", "req", 630, 705, 0, 12, false, 0));
        day0.add(new WidgetData.Lesson("생화학 1", "301동 105호", "req", 720, 795, 0, 18, false, 3));
        day0.add(new WidgetData.Lesson("모임", "", "req", 900, 975, 0, 12, false, 0));
        day0.add(new WidgetData.Lesson("물리학 1", "", "req", 1020, 1095, 0, -1, false, 0));
        o.append(",\"lines\":[");
        for (int i = 0; i < day0.size(); i++) {
            WidgetData.Lesson l = day0.get(i);
            o.append(i == 0 ? "" : ",").append(q(ClassAlerts.headOf(l) + "|" + ClassAlerts.titleOf(l) + "|" + ClassAlerts.lineOf(l) + "|" + ClassAlerts.textOf(day0, l)));
        }
        o.append("]");
        // 펼친 알림의 줄바꿈(Wrap): 줄을 못 바꾸는 자리는 |, 줄이 안 바뀌는 띄어쓰기는 ~ 로 적는다. 앞의 다섯은 제목
        String[] shown = { "유전학, 10:18 출발", "대학 글쓰기 2: 과학기술 글쓰기, 17:00 시작", "유전학 강의실이 바뀌었어요", "2027년 1학기 수강편람이 나왔어요", "Biology",
            "12분, 25동에서 83동 201호까지", "71동 대강당(지하)에서\n71동 LAB으로", "수강편람 11월 20일 09:00 기준" };
        o.append(",\"wrap\":[");
        for (int i = 0; i < shown.length; i++) {
            o.append(i == 0 ? "" : ",").append(q((i < 5 ? Wrap.title(shown[i]) : Wrap.text(shown[i])).replace('\u2060', '|').replace('\u00A0', '~')));
        }
        o.append("]");
        // 앱을 오래 안 연 갤럭시의 펼친 글(update255): 하루, 꼭 12일, 12일 1분, 기기 시각이 뒤로 간 때
        o.append(",\"reminded\":[");
        long day = 24 * 60 * 60_000L;
        long[] ago = { day, 12 * day, 12 * day + 60_000L, -day };
        for (int i = 0; i < ago.length; i++) o.append(i == 0 ? "" : ",").append(q(ClassAlerts.reminded("12분, 83동 201호까지", 100 * day, 100 * day - ago[i])));
        o.append("]");
        // 편람 알림의 바뀐 것(update220): 제목|줄들. 그리고 조사
        String[][] changes = { { "83동 201호", "81동 101호" }, { "302동 1105호", "301동 1105호" }, { "302동 B1105호", "301동 1105호" }, { "월수 10:30~11:45", "화목 11:00~12:15" },
            { "월수 10:30~11:45 83동 201호", "화목 11:00~12:15 81동 101호" }, { "금 09:00~12:00", "금 13:00~16:00" }, { "강의실 미정", "83동 201호" }, { "83동 201호", "강의실 미정" },
            { "월수 10:30~11:45", "시간 미정" }, { "83동 201호", "" } };
        o.append(",\"changed\":[");
        for (int i = 0; i < changes.length; i++) {
            o.append(i == 0 ? "" : ",").append(q(BookNews.titleOf("유전학", "강의실", changes[i][1]) + "|" + String.join("|", BookNews.changed(changes[i][0], changes[i][1]))));
        }
        o.append("],\"toward\":{");
        String[] ends = { "12:00", "11:45", "83동 201호", "시간 미정", "71동 강당", "71동 서울", "71동 대강당(지하)", "71동 LAB", "71동 M", "71동 10", "71동 7", "61동 321호, 105~107호(15:30~16:45)" };
        for (int i = 0; i < ends.length; i++) o.append(i == 0 ? "" : ",").append(q(ends[i])).append(":").append(q(BookNews.toward(ends[i])));
        o.append("}");
        o.append(",\"defaultOn\":[").append(BookNews.onByDefault(at(2026, 11, 14, 23, 59))).append(",").append(BookNews.onByDefault(at(2026, 11, 15, 0, 0))).append("]");
        o.append(",\"quiet\":[").append(BookNews.quiet(at(2026, 11, 20, 21, 59).getTimeInMillis())).append(",")
            .append(BookNews.quiet(at(2026, 11, 20, 22, 0).getTimeInMillis())).append(",").append(BookNews.quiet(at(2026, 11, 21, 7, 59).getTimeInMillis()))
            .append(",").append(BookNews.quiet(at(2026, 11, 21, 8, 0).getTimeInMillis())).append("]");
        long h = 60 * 60_000L;
        o.append(",\"nextCheck\":[").append(q(when(BookNews.nextCheck(at(2026, 11, 20, 23, 0).getTimeInMillis(), at(2026, 11, 20, 18, 40).getTimeInMillis(), true))))
            .append(",").append(q(when(BookNews.nextCheck(at(2026, 11, 21, 6, 0).getTimeInMillis(), at(2026, 11, 20, 18, 40).getTimeInMillis(), true))))
            .append(",").append(q(when(BookNews.nextCheck(at(2026, 11, 21, 8, 30).getTimeInMillis(), at(2026, 11, 21, 8, 20).getTimeInMillis(), true))))
            .append(",").append(q(when(BookNews.nextCheck(at(2026, 11, 21, 23, 0).getTimeInMillis(), 0, false)))).append("]");
        o.append("}");
        System.out.write(o.toString().getBytes(StandardCharsets.UTF_8));
        System.out.flush();
    }
}
