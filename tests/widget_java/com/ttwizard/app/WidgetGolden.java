package com.ttwizard.app;

import java.io.IOException;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;
import java.util.TreeSet;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 안드로이드의 답을 JSON 으로 찍는다(update207). 아이폰 위젯과 알림은 같은 셈을 Swift 로 옮긴 것이라 이 답과 견준다:
 *   tests/widget_golden.py 가 적은 물음(한 줄에 하나, 칸은 탭)을 차례대로 답해 배열로 낸다. Swift 시험은 그 답을 담은 app/ios/App/Tests/Fixtures/golden.json 을 읽는다.
 *   동선 지도의 짜임(map)은 app/src/widget-map.js 가 견준다(tests/test_ios_map.py).
 *   java -cp <out> com.ttwizard.app.WidgetGolden <물음 파일> <자료 폴더> [basemap.json campus.json routes.json]
 * 시각은 모두 한국 시간대의 기기로 보고, 답에는 초(epoch)로 적는다.
 */
public final class WidgetGolden {

    private static final Map<String, WidgetData> DATA = new HashMap<>();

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

    private static Calendar when(String s) {
        String[] p = s.split("[- :]");
        Calendar c = Calendar.getInstance();
        c.clear();
        c.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2]), Integer.parseInt(p[3]), Integer.parseInt(p[4]),
            p.length > 5 ? Integer.parseInt(p[5]) : 0);
        return c;
    }

    private static String list(List<String> items) {
        return "[" + String.join(",", items) + "]";
    }

    private static String num(double x) {
        double r = Math.round(x * 1000) / 1000.0;
        return r == Math.rint(r) && Math.abs(r) < 1e15 ? String.valueOf((long) r) : String.valueOf(r);
    }

    private static String nums(float[] a) {
        List<String> out = new ArrayList<>();
        for (float x : a) out.add(num(x));
        return list(out);
    }

    private static String read(Path p) throws Exception {
        return new String(Files.readAllBytes(p), StandardCharsets.UTF_8);
    }

    private static WidgetData data(String folder, String name) throws Exception {
        if (!DATA.containsKey(name)) DATA.put(name, WidgetData.parse(read(Paths.get(folder, name + ".json"))));
        return DATA.get(name);
    }

    /** 그 시각에 위젯이 보일 것 */
    private static String at(WidgetData d, Calendar now) {
        StringBuilder o = new StringBuilder("{\"theme\":").append(d.theme(now)).append(",\"change\":").append(d.nextChange(now) / 1000)
            .append(",\"tick\":").append(d.nextTick(now, true)[0] / 1000).append(",\"line\":").append(WidgetData.nowLineTime(now).getTimeInMillis() / 1000);
        WidgetData.Term t = d.termOn(now);
        o.append(",\"sem\":").append(t == null ? "null" : q(t.sem)).append(",\"now\":")
            .append(t == null ? -1 : WidgetData.nowLine(t, now, WidgetData.hours(t, WidgetData.dayCount(t))));
        if (t == null) return o.append("}").toString();
        List<WidgetData.Lesson> today = t.on(now);
        List<String> rows = new ArrayList<>();
        for (int fit = 1; fit <= 5; fit++) rows.add(Arrays.toString(WidgetData.rowsToShow(today, WidgetData.minuteOfDay(now), fit)).replace(" ", ""));
        o.append(",\"today\":").append(today.size()).append(",\"rows\":").append(list(rows));
        WidgetData.Next n = WidgetData.next(t, now);
        if (n == null) return o.append(",\"next\":null}").toString();
        List<WidgetData.Lesson> day = t.on(n.day);
        WidgetData.Hero h = WidgetData.hero(t, n);
        return o.append(",\"next\":{\"kind\":").append(n.kind).append(",\"index\":").append(day.indexOf(n.lesson)).append(",\"name\":").append(q(n.lesson.name))
            .append(",\"current\":").append(n.current == null ? -1 : today.indexOf(n.current)).append(",\"day\":").append(WidgetData.ymd(n.day))
            .append(",\"ahead\":").append(n.daysAhead).append("},\"hero\":[").append(h.kind).append(",").append(h.minute).append(",").append(h.walk)
            .append(",").append(q(h.from)).append(",").append(h.late).append("]}").toString();
    }

    private static String lesson(WidgetData.Lesson l) {
        return "[" + q(l.name) + "," + q(l.place) + "," + q(l.cls) + "," + l.start + "," + l.end + "," + l.color + "," + l.tree + "," + l.walk + "," + l.fromHome + ","
            + l.late + "," + q(l.b) + "," + l.back + "," + q(l.key) + "," + l.leave() + "]";
    }

    /** 시간이 정해지지 않은 강의(update277): 이름, 교과구분, 색, 트리 자리, 열쇠, 누르면 여는 주소 */
    private static String items(WidgetData.Term t) {
        List<String> out = new ArrayList<>();
        for (WidgetData.Lesson l : t.untimedItems) {
            out.add("[" + q(l.name) + "," + q(l.cls) + "," + l.color + "," + l.tree + "," + q(l.key) + "," + q(WidgetData.itemUrl(ClassAlerts.OPEN_URL, t.sem, t.id, l.key)) + "]");
        }
        return list(out);
    }

    private static String ints(int[] a) {
        return Arrays.toString(a).replace(" ", "");
    }

    /** 학기마다 주간 격자 아래의 줄(WeekRows): 보이는 수, 못 보인 수, 격자 높이, 줄 높이, 그림 높이, 격자에 보일 시각, 줄마다 누르는 자리 */
    private static String rows(WidgetData d, float room, float foot, float font) {
        List<String> out = new ArrayList<>();
        for (WidgetData.Term t : d.terms) {
            WidgetData.WeekRows r = new WidgetData.WeekRows(t, room, foot, font);
            List<String> hits = new ArrayList<>();
            for (int i = 0; i < r.shown; i++) hits.add(nums(r.hit(i)));
            out.add("[" + r.shown + "," + r.more + "," + num(r.grid) + "," + num(r.row) + "," + num(r.full) + "," + ints(r.hours) + "," + list(hits) + "]");
        }
        return list(out);
    }

    /** 주간 격자의 칸 하나: 글의 줄 수와 위아래 여백 */
    private static String cell(float h, float font) {
        return "[" + WidgetData.cellLines(h, font) + "," + num(WidgetData.cellPad(h, font)) + "]";
    }

    /** 학기마다 읽은 값과 요일마다의 셈 */
    private static String terms(WidgetData d, float w, float h, float font) {
        List<String> out = new ArrayList<>();
        for (WidgetData.Term t : d.terms) {
            int shown = WidgetData.dayCount(t);
            WidgetData.WeekGrid g = new WidgetData.WeekGrid(t, WidgetData.shownHours(t, shown, h, font), w, h, 1, font);
            List<String> days = new ArrayList<>();
            for (int k = 0; k < 7; k++) {
                List<WidgetData.Lesson> day = t.days.get(k);
                int[] lane = new int[day.size()], lanes = new int[day.size()];
                WidgetData.laneOf(day, lane, lanes);
                List<String> lessons = new ArrayList<>(), boxes = new ArrayList<>(), legs = new ArrayList<>(), stops = new ArrayList<>(), urls = new ArrayList<>(), before = new ArrayList<>();
                for (int i = 0; i < day.size(); i++) {
                    WidgetData.Lesson l = day.get(i), prev = WidgetData.placedBefore(day, l);
                    lessons.add(lesson(l));
                    boxes.add("[" + lane[i] + "," + lanes[i] + "," + nums(g.box(k, l, lane[i], lanes[i])).substring(1));
                    urls.add(q(WidgetData.itemUrl(ClassAlerts.OPEN_URL, t.sem, t.id, l.key)));
                    before.add(prev == null ? "null" : q(WidgetData.buildingPart(prev.place)));
                }
                for (WidgetData.Leg lg : WidgetData.legs(day, d.home)) legs.add(q(lg.from + ">" + lg.to + ":" + lg.num));
                for (WidgetData.Stop s : WidgetData.stops(day, d.home)) stops.add(q(s.b + ":" + s.label()));
                days.add("{\"lessons\":" + list(lessons) + ",\"boxes\":" + list(boxes) + ",\"legs\":" + list(legs) + ",\"stops\":" + list(stops)
                    + ",\"walk\":" + WidgetData.dayWalk(day) + ",\"urls\":" + list(urls) + ",\"before\":" + list(before)
                    + ",\"open\":" + q(WidgetData.openUrl(ClassAlerts.OPEN_URL, t.sem, k)) + "}");
            }
            List<String> skip = new ArrayList<>();
            for (int s : new TreeSet<>(t.skip)) skip.add(String.valueOf(s));
            out.add("{\"sem\":" + q(t.sem) + ",\"id\":" + q(t.id) + ",\"label\":" + q(t.label) + ",\"title\":" + q(t.title) + ",\"dates\":[" + t.from + "," + t.to + ","
                + t.start + "," + t.end + "],\"skip\":" + list(skip) + ",\"untimed\":" + t.untimed + ",\"items\":" + items(t) + ",\"timed\":" + t.timed() + ",\"shown\":" + shown
                + ",\"hours\":" + ints(WidgetData.hours(t, shown)) + ",\"seen\":" + ints(g.hours) + ",\"days\":" + list(days) + "}");
        }
        return "{\"colors\":" + q(d.colors) + ",\"home\":" + q(d.home) + ",\"scheme\":" + q(d.scheme) + ",\"off\":" + q(d.themeOff) + ",\"terms\":" + list(out) + "}";
    }

    /** now 뒤의 수업 알림을 차례로 count 개: 알리고 나면 그다음 것 */
    private static String alerts(WidgetData d, int lead, Calendar now, int count) {
        List<String> out = new ArrayList<>();
        Calendar at = (Calendar) now.clone();
        while (out.size() < count) {
            List<ClassAlerts.Alert> next = ClassAlerts.next(d, lead, at, at.getTimeInMillis());
            if (next.isEmpty()) break;
            for (ClassAlerts.Alert a : next) {
                out.add("[" + a.at / 1000 + "," + a.depart / 1000 + "," + q(a.title) + "," + q(a.text) + "," + q(a.url) + "]");
                at.setTimeInMillis(a.at);
            }
        }
        return list(out.subList(0, Math.min(count, out.size())));
    }

    /** 편람 알림의 제목과 바뀐 것의 줄들(update220) */
    private static String changed(String now, String was) {
        List<String> out = new ArrayList<>();
        out.add(q(BookNews.titleOf("유전학", "강의실", was)));
        for (String line : BookNews.changed(now, was)) out.add(q(line));
        return list(out);
    }

    private static String book(BookNews.Result r) {
        if (r == null) return "null";
        List<String> notes = new ArrayList<>(), terms = new ArrayList<>();
        for (BookNews.Note n : r.notes) notes.add("[" + q(n.title) + "," + q(n.text) + "," + q(n.url) + "]");
        for (String t : r.terms) terms.add(q(t));
        return "{\"notes\":" + list(notes) + ",\"seen\":" + q(r.seen) + ",\"terms\":" + list(terms) + "}";
    }

    private static String watches(WidgetData d) {
        List<String> out = new ArrayList<>();
        for (BookNews.Watch w : BookNews.watches(d)) out.add("[" + q(w.sem) + "," + q(w.key) + "," + q(w.name) + "," + q(w.tt) + "]");
        return list(out);
    }

    private static JSONObject limits(String folder, String name) throws Exception {
        return new JSONObject(read(Paths.get(folder, "limits.json"))).optJSONObject(name);
    }

    private static LimitNews.Watch watch(JSONObject one) {
        return LimitNews.Watch.parse(String.valueOf(one.optJSONObject("watch")));
    }

    private static String kept(LimitNews.Watch w) {
        return w == null ? "null" : "[" + q(w.uid) + "," + q(w.token) + "," + w.seen + "," + w.last + "," + w.told + "]";
    }

    /** 맡은 계정으로 본인의 제한을 묻는 일(LimitNews): 물은 것, 적어 둘 것, 알릴 것. 서버의 답은 자료에 차례대로 지어 두었고, 모자라면 네트워크가 끊긴 것으로 본다 */
    private static String limit(JSONObject one, long now) {
        LimitNews.Watch w = watch(one);
        JSONArray replies = one.optJSONArray("replies");
        List<String> asked = new ArrayList<>();
        LimitNews.Result r = LimitNews.look(w, (url, bearer, form) -> {
            JSONObject reply = replies.optJSONObject(asked.size());
            asked.add("[" + q(url) + "," + q(bearer == null ? "" : bearer) + "," + q(form == null ? "" : form) + "]");
            if (reply == null) throw new IOException("offline");
            return new LimitNews.Reply(reply.optInt("status", 0), reply.optString("body"));
        }, now);
        return "{\"due\":" + LimitNews.due(w, now) + ",\"asked\":" + list(asked) + ",\"known\":" + (r != null) + ",\"keep\":" + kept(r == null ? null : r.keep)
            + ",\"note\":" + (r == null || r.note == null ? "null" : "[" + q(r.note.title) + "," + q(r.note.text) + "]") + "}";
    }

    /** 그날 지도의 짜임(RouteMap.plan) */
    private static String map(RouteMap m, String home, String[] stops, int w, int h, float dp) {
        List<WidgetData.Lesson> day = new ArrayList<>();
        for (int i = 0; i < stops.length; i++) day.add(new WidgetData.Lesson("x", "", "etc", 540 + i, 541 + i, 0, 5, true, 0, stops[i], -1));
        RouteMap.Plan p = m.plan(day, home, w, h, dp);
        if (p == null) return "null";
        List<String> legs = new ArrayList<>(), spots = new ArrayList<>();
        for (int i = 0; i < p.drawn.size(); i++) {
            List<String> stubs = new ArrayList<>();
            for (float[] s : p.stubs.get(i)) stubs.add(nums(s));
            legs.add("{\"back\":" + p.back.get(i) + ",\"ends\":[" + q(p.ends.get(i)[0]) + "," + q(p.ends.get(i)[1]) + "],\"px\":" + nums(p.drawn.get(i)) + ",\"stubs\":" + list(stubs) + "}");
        }
        for (int i = 0; i < p.spots.size(); i++) spots.add("[" + num(p.spots.get(i)[0]) + "," + num(p.spots.get(i)[1]) + "," + q(p.labels.get(i)) + "]");
        return "{\"legs\":" + list(legs) + ",\"spots\":" + list(spots) + ",\"home\":" + (p.home == null ? "null" : "[" + num(p.x(p.home[0])) + "," + num(p.y(p.home[1])) + "]")
            + ",\"view\":[" + p.scale + "," + p.ox + "," + p.oy + "," + p.metersPerPx + "]}";
    }

    public static void main(String[] args) throws Exception {
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Seoul"));
        RouteMap m = args.length < 5 ? null : RouteMap.parse(read(Paths.get(args[2])), read(Paths.get(args[3])), read(Paths.get(args[4])));
        List<String> out = new ArrayList<>();
        for (String line : Files.readAllLines(Paths.get(args[0]), StandardCharsets.UTF_8)) {
            String[] c = line.split("\t", -1);
            switch (c[0]) {
                case "at": out.add(at(data(args[1], c[1]), when(c[2]))); break;
                case "terms": out.add(terms(data(args[1], c[1]), Float.parseFloat(c[2]), Float.parseFloat(c[3]), Float.parseFloat(c[4]))); break;
                case "rows": out.add(rows(data(args[1], c[1]), Float.parseFloat(c[2]), Float.parseFloat(c[3]), Float.parseFloat(c[4]))); break;
                case "cell": out.add(cell(Float.parseFloat(c[1]), Float.parseFloat(c[2]))); break;
                case "alerts": out.add(alerts(data(args[1], c[1]), Integer.parseInt(c[2]), when(c[3]), Integer.parseInt(c[4]))); break;
                case "watches": out.add(watches(data(args[1], c[1]))); break;
                case "book": out.add(book(BookNews.check(read(Paths.get(args[1], c[1] + ".json")), BookNews.watches(data(args[1], c[2])),
                    c[3].equals("null") ? null : c[3], c[4].equals("null") ? null : c[4].isEmpty() ? new ArrayList<>() : Arrays.asList(c[4].split(","))))); break;
                case "check": out.add(String.valueOf(BookNews.nextCheck(when(c[1]).getTimeInMillis(), c[2].isEmpty() ? 0 : when(c[2]).getTimeInMillis(), c[3].equals("1")) / 1000)); break;
                case "changed": out.add(changed(c[1], c[2])); break;
                case "quiet": out.add(String.valueOf(BookNews.quiet(when(c[1]).getTimeInMillis()))); break;
                case "glue": out.add(q(WidgetData.glueTail(c[1], s -> s.length() <= Integer.parseInt(c[2])))); break;
                case "buildings": out.add(list(Arrays.asList(q(WidgetData.buildings(c[1])), q(WidgetData.buildingPart(c[1]))))); break;
                case "limit": out.add(limit(limits(args[1], c[1]), when(c[2]).getTimeInMillis())); break;
                case "login": out.add(kept(LimitNews.Watch.of(c[2], c[3], c[4], c[5], watch(limits(args[1], c[1]))))); break;
                case "map": out.add(map(m, c[1], c[2].split(",", -1), Integer.parseInt(c[3]), Integer.parseInt(c[4]), Float.parseFloat(c[5]))); break;
                default: throw new IllegalArgumentException(line);
            }
        }
        new PrintStream(System.out, true, "UTF-8").println("[" + String.join(",\n", out) + "]");
    }
}
