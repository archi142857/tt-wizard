package com.ttwizard.app;

import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.List;
import java.util.TimeZone;

/**
 * tests/test_widgets.py 가 부른다: 화면이 만든 위젯 자료(node 로 web/js/timetables.js 의 widgetData 를 돌린 JSON)를 앱의 WidgetData 로 읽고
 * 정한 시각마다 무엇을 보일지 JSON 으로 찍는다. 안드로이드 화면 코드 없이(org.json 은 tests/widget_java 의 작은 것) 돈다.
 *   java -cp <out> com.ttwizard.app.WidgetCheck <자료.json> [basemap.json campus.json routes.json]
 * 뒤 셋을 주면 동선 지도 위젯의 자료 읽기(RouteMap)와 그날 지도의 짜임(plan)을 실제 자료로 본다(update71).
 */
public final class WidgetCheck {

    private static final TimeZone SEOUL = TimeZone.getTimeZone("Asia/Seoul");

    private static Calendar at(int y, int m, int d, int hh, int mm) {
        Calendar c = Calendar.getInstance(SEOUL);
        c.clear();
        c.set(y, m - 1, d, hh, mm, 0);
        return c;
    }

    private static String q(String s) {
        StringBuilder out = new StringBuilder("\"");
        for (char ch : s.toCharArray()) {
            if (ch == '"' || ch == '\\') out.append('\\').append(ch);
            else if (ch < 0x20) out.append(String.format("\\u%04x", (int) ch));
            else out.append(ch);
        }
        return out.append('"').toString();
    }

    private static String next(WidgetData d, Calendar now) {
        WidgetData.Term t = d.termOn(now);
        if (t == null) return "null";
        WidgetData.Next n = WidgetData.next(t, now);
        if (n == null) return "{\"sem\":" + q(t.sem) + ",\"next\":null}";
        String[] kinds = { "today", "now", "later" };
        WidgetData.Lesson l = n.lesson;
        return "{\"sem\":" + q(t.sem) + ",\"kind\":" + q(kinds[n.kind]) + ",\"name\":" + q(l.name) + ",\"start\":" + q(WidgetData.hm(l.start))
            + ",\"day\":" + WidgetData.ymd(n.day) + ",\"ahead\":" + n.daysAhead + ",\"current\":" + (n.current == null ? "null" : q(n.current.name))
            + ",\"leave\":" + (l.leave() < 0 ? "null" : q(WidgetData.hm(l.leave()))) + ",\"walk\":" + l.walk + ",\"late\":" + l.late + "}";
    }

    private static String ms(long at) {
        Calendar c = Calendar.getInstance(SEOUL);
        c.setTimeInMillis(at);
        return q(String.format("%d-%02d-%02d %02d:%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH),
            c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE)));
    }

    private static String change(WidgetData d, Calendar now) {
        return ms(d.nextChange(now));
    }

    private static Calendar when(String s) {
        String[] p = s.split("[- :]");
        return at(Integer.parseInt(p[0]), Integer.parseInt(p[1]), Integer.parseInt(p[2]), Integer.parseInt(p[3]), Integer.parseInt(p[4]));
    }

    private static String hero(WidgetData.Hero h) {
        String[] kinds = { "leave", "walk", "end", "start" };
        return "{\"kind\":" + q(kinds[h.kind]) + ",\"at\":" + (h.minute < 0 ? "null" : q(WidgetData.hm(h.minute))) + ",\"walk\":" + h.walk
            + ",\"from\":" + q(h.from) + ",\"late\":" + h.late + "}";
    }

    private static WidgetData.Lesson placed(String b, int walk) {
        return new WidgetData.Lesson("x", b.isEmpty() ? "" : b + "동", "etc", 540, 600, 0, walk, true, 0, b, b.equals("Y") ? 9 : -1);
    }

    private static String legs(List<WidgetData.Leg> list) {
        StringBuilder s = new StringBuilder("[");
        for (WidgetData.Leg l : list) s.append(s.length() == 1 ? "" : ",").append(q(l.from + ">" + l.to + ":" + l.num));
        return s.append("]").toString();
    }

    private static String stops(List<WidgetData.Stop> list) {
        StringBuilder s = new StringBuilder("[");
        for (WidgetData.Stop x : list) s.append(s.length() == 1 ? "" : ",").append(q(x.b + ":" + x.label()));
        return s.append("]").toString();
    }

    /** 실제 자료(앱에 넣는 data/*.json)로 읽기와 그날 지도의 짜임: 정문 → 첫·가운데·끝 건물(번호 1·2·3) → 정문, 4×2 위젯 그림(800×330 화소, dp 2.5) */
    private static String real(String basemap, String campus, String routes) throws Exception {
        RouteMap m = RouteMap.parse(read(basemap), read(campus), read(routes));
        String[] ids = new String(Files.readAllBytes(Paths.get(campus)), StandardCharsets.UTF_8).replaceAll("(?s).*?\"ids\":\\[(.*?)\\].*", "$1").replace("\"", "").split(",");
        List<String> rooms = new ArrayList<>();
        for (String id : ids) if (!id.equals("GATE")) rooms.add(id); // 출발 지점(정문)이 아닌 지점
        String home = "GATE";
        String[] picks = { rooms.get(1), rooms.get(rooms.size() / 2), rooms.get(rooms.size() - 1) };
        List<WidgetData.Lesson> day = new ArrayList<>();
        for (int i = 0; i < 3; i++) day.add(new WidgetData.Lesson("x" + i, picks[i] + "동", "etc", 540 + i * 90, 615 + i * 90, 0, 5, i == 0, 0, picks[i], i == 2 ? 5 : -1));
        RouteMap.Plan p = m.plan(day, home, 800, 330, 2.5f);
        StringBuilder spots = new StringBuilder("[");
        for (float[] xy : p.spots) spots.append(spots.length() == 1 ? "" : ",").append("[").append(xy[0]).append(",").append(xy[1]).append("]");
        double[] path = m.path(picks[0], picks[1]);
        // 그린 선과 점선(update73): 구간마다 그린 선의 첫 변(원래 화소)·그린 첫 점, 점선 {선 끝 x, y, 핀 x, y}
        StringBuilder drawn = new StringBuilder("["), stubs = new StringBuilder("[");
        for (int i = 0; i < p.drawn.size(); i++) {
            double[] w = p.lines.get(i);
            float[] d = p.drawn.get(i);
            drawn.append(i == 0 ? "" : ",").append("[").append(p.x(w[0])).append(",").append(p.y(w[1])).append(",").append(p.x(w[2])).append(",")
                .append(p.y(w[3])).append(",").append(d[0]).append(",").append(d[1]).append(",").append(d[d.length - 2]).append(",").append(d[d.length - 1])
                .append(",").append(d.length / 2).append("]");
            stubs.append(i == 0 ? "" : ",").append("[");
            for (int k = 0; k < p.stubs.get(i).size(); k++) {
                float[] st = p.stubs.get(i).get(k);
                stubs.append(k == 0 ? "" : ",").append("[").append(st[0]).append(",").append(st[1]).append(",").append(st[2]).append(",").append(st[3]).append("]");
            }
            stubs.append("]");
        }
        return "{\"buildings\":" + m.areas.get("building").size() + ",\"roads\":" + m.lines.get("road").size()
            + ",\"where\":" + m.where.size() + ",\"picks\":" + q(String.join("|", picks)) + ",\"lines\":" + p.lines.size() + ",\"back\":" + p.back
            + ",\"labels\":" + q(String.join("|", p.labels)) + ",\"spots\":" + spots + "]" + ",\"home\":[" + p.x(p.home[0]) + "," + p.y(p.home[1]) + "]"
            + ",\"zoom\":" + Math.log(p.scale / 640.0) / Math.log(2) + ",\"mpp\":" + p.metersPerPx
            + ",\"path\":[" + path.length / 2 + "," + RouteMap.lat(path[1]) + "," + (path[0] * 360 - 180) + "," + RouteMap.lat(path[path.length - 1]) + ","
            + (path[path.length - 2] * 360 - 180) + "],\"drawn\":" + drawn + "],\"stubs\":" + stubs + "],\"under\":" + under(m, rooms) + "}";
    }

    /**
     * 출처 글에 가리는 핀(update255): 건물 셋을 고른 날 120개를 위젯 크기 셋(4×2 의 낮은 것과 높은 것, 4×4)과 글자 배율 셋으로 그린다. 폭 190·줄 높이 17.4(12sp, 대체 글꼴)를 배율만큼 키운 글.
     * 반환: 크기와 배율마다 [글 밑에 번호가 가리는 날(전), (이제), 핀이 조금이라도 가리는 날(이제), 지도가 달라진 날, 가장 많이 줄인 배율]
     */
    private static String under(RouteMap m, List<String> rooms) {
        StringBuilder out = new StringBuilder("{");
        float dp = 2;
        int[][] sizes = { { 230, 67 }, { 320, 132 }, { 320, 300 } };
        float[] scales = { 1, 1.3f, 2 };
        for (int[] wh : sizes) for (float k : scales) {
            java.util.Random rnd = new java.util.Random(7);
            int w = Math.round(wh[0] * dp), h = Math.round(wh[1] * dp), before = 0, after = 0, part = 0, moved = 0;
            float tw = Math.min(wh[0], 190 * k + 12) * dp, th = (17.4f * k + 2) * dp;
            double least = 1;
            for (int n = 0; n < 120; n++) {
                List<WidgetData.Lesson> day = new ArrayList<>();
                for (int i = 0; i < 3; i++) day.add(new WidgetData.Lesson("x", "", "etc", 540 + i * 90, 615 + i * 90, 0, 5, i == 0, 0, rooms.get(rnd.nextInt(rooms.size())), -1));
                RouteMap.Plan a = m.plan(day, "GATE", w, h, dp), b = m.plan(day, "GATE", w, h, dp, tw, th);
                if (hidden(a, w - tw, h - th, 5 * dp, dp)) before++;
                if (hidden(b, w - tw, h - th, 5 * dp, dp)) after++;
                if (hidden(b, w - tw, h - th, 14 * dp, dp)) part++;
                if (a.scale != b.scale || a.oy != b.oy) moved++;
                least = Math.min(least, b.scale / a.scale);
            }
            out.append(out.length() == 1 ? "" : ",").append(q(wh[0] + "x" + wh[1] + "@" + k)).append(":[").append(before).append(",").append(after).append(",").append(part).append(",")
                .append(moved).append(",").append(Math.round(least * 100) / 100.0).append("]");
        }
        return out.append("}").toString();
    }

    private static boolean hidden(RouteMap.Plan p, float left, float top, float below, float dp) {
        List<float[]> pins = new ArrayList<>(p.spots);
        if (p.home != null) pins.add(new float[] { p.x(p.home[0]), p.y(p.home[1]) });
        for (float[] s : pins) if (s[0] + 14 * dp > left && s[1] + below > top + 0.01f) return true;
        return false;
    }

    private static String floats(float[] a) {
        StringBuilder s = new StringBuilder("[");
        for (int i = 0; i < a.length; i++) s.append(i == 0 ? "" : ",").append(Math.round(a[i] * 1000) / 1000.0);
        return s.append("]").toString();
    }

    private static String read(String path) throws Exception {
        return new String(Files.readAllBytes(Paths.get(path)), StandardCharsets.UTF_8);
    }

    private static WidgetData.Lesson lesson(int start, int end) {
        return new WidgetData.Lesson("x", "", "etc", start, end, 0, -1, true, 0);
    }

    public static void main(String[] args) throws Exception {
        String json = new String(Files.readAllBytes(Paths.get(args[0])), StandardCharsets.UTF_8);
        WidgetData d = WidgetData.parse(json);
        StringBuilder out = new StringBuilder("{");
        WidgetData.Term a = d.terms.get(0);
        out.append("\"terms\":").append(d.terms.size()).append(",\"colors\":").append(q(d.colors));
        out.append(",\"first\":{\"sem\":").append(q(a.sem)).append(",\"label\":").append(q(a.label)).append(",\"title\":").append(q(a.title))
            .append(",\"from\":").append(a.from).append(",\"to\":").append(a.to).append(",\"untimed\":").append(a.untimed)
            .append(",\"monday\":").append(a.days.get(0).size()).append(",\"place\":").append(q(a.days.get(0).get(0).place)).append("}");
        // 크리스마스 트리 자리(update142): 화면이 준 이름을 TREE 차례로 읽는다(월요일 둘, 금요일 하나). 모르는 이름은 -1(색 번호로 칠한다)
        out.append(",\"tree\":[").append(a.days.get(0).get(0).tree).append(",").append(a.days.get(0).get(1).tree).append(",").append(a.days.get(4).get(0).tree)
            .append("],\"treeNames\":[").append(WidgetData.treeIndex("star")).append(",").append(WidgetData.treeIndex("leaf-6")).append(",")
            .append(WidgetData.treeIndex("trunk")).append(",").append(WidgetData.treeIndex("leaf-7")).append(",").append(WidgetData.treeIndex("")).append("]");
        // 정한 시각마다 다음 수업(2026-10-26 은 월요일)
        String[][] cases = {
            { "monMorning", "2026-10-26 08:00" }, { "monFirst", "2026-10-26 10:00" }, { "monLast", "2026-10-26 11:30" },
            { "monAfter", "2026-10-26 13:00" }, { "friEvening", "2026-10-30 18:00" }, { "sunday", "2026-11-01 12:00" },
            { "winter", "2026-12-25 12:00" }, { "summer", "2026-08-20 12:00" }, { "lastDay", "2026-12-21 18:00" },
        };
        out.append(",\"next\":{");
        for (int i = 0; i < cases.length; i++) {
            String[] p = cases[i][1].split("[- :]");
            Calendar now = at(Integer.parseInt(p[0]), Integer.parseInt(p[1]), Integer.parseInt(p[2]), Integer.parseInt(p[3]), Integer.parseInt(p[4]));
            out.append(i == 0 ? "" : ",").append(q(cases[i][0])).append(":").append(next(d, now));
        }
        // 학사 일정이 든 자료(update208): 쉬는 월요일, 종강일(월) 저녁, 종강 뒤 보강 기간(다음 학기가 있으면 그 학기, 없으면 이번 학기에 남은 수업 없음), 개강일보다 앞
        WidgetData dated = WidgetData.parse(new String(Files.readAllBytes(Paths.get(args[4])), StandardCharsets.UTF_8));
        String day = "[{\"name\":\"x\",\"start\":540,\"end\":600}]", week7 = "[" + day + ",[],[],[],[],[],[]]";
        WidgetData only = WidgetData.parse("{\"v\":1,\"terms\":[{\"sem\":\"2026-2\",\"from\":\"2026-09-01\",\"to\":\"2026-12-21\",\"start\":\"2026-09-02\",\"end\":\"2026-12-14\","
            + "\"skip\":[\"2026-10-26\",\"모름\",null],\"days\":" + week7 + "}]}");
        WidgetData blank = WidgetData.parse("{\"v\":1,\"terms\":[{\"sem\":\"2026-2\",\"from\":\"2026-09-01\",\"to\":\"2026-12-21\",\"start\":\"2026-09-02\",\"end\":\"2026-12-14\",\"days\":" + week7
            + "},{\"sem\":\"2026-W\",\"from\":\"2026-12-22\",\"to\":\"2027-02-28\",\"start\":\"바름\",\"end\":\"2027-01-25\",\"days\":[[],[],[],[],[],[],[]]}]}");
        out.append("},\"dated\":{\"holiday\":").append(next(dated, at(2026, 10, 26, 8, 0))).append(",\"lastDay\":").append(next(dated, at(2026, 12, 14, 18, 0)))
            .append(",\"after\":").append(next(dated, at(2026, 12, 15, 8, 0))).append(",\"makeup\":").append(next(only, at(2026, 12, 15, 8, 0)))
            .append(",\"gone\":").append(only.termOn(at(2026, 12, 22, 8, 0)) == null).append(",\"blank\":").append(next(blank, at(2026, 12, 15, 8, 0)))
            .append(",\"before\":").append(next(only, at(2026, 9, 1, 8, 0))).append(",\"off\":[").append(only.terms.get(0).on(at(2026, 10, 26, 0, 0)).size())
            .append(",").append(only.terms.get(0).on(at(2026, 11, 2, 0, 0)).size()).append(",").append(only.terms.get(0).on(at(2026, 12, 14, 0, 0)).size()).append("]");
        out.append("},\"change\":[").append(change(d, at(2026, 10, 26, 8, 0))).append(",").append(change(d, at(2026, 10, 26, 10, 0)))
            .append(",").append(change(d, at(2026, 10, 26, 12, 30))).append(",").append(change(d, at(2026, 12, 25, 9, 0))).append("]");
        // 오늘 수업 행 고르기: 수업 다섯(9~10, 10~11, ...)에 행 셋, 하나
        List<WidgetData.Lesson> five = new ArrayList<>();
        for (int h = 9; h < 14; h++) five.add(lesson(h * 60, h * 60 + 50));
        int[][] rows = { WidgetData.rowsToShow(five, 8 * 60, 3), WidgetData.rowsToShow(five, 10 * 60 + 55, 3), WidgetData.rowsToShow(five, 12 * 60 + 10, 3),
            WidgetData.rowsToShow(five, 15 * 60, 3), WidgetData.rowsToShow(five, 8 * 60, 1), WidgetData.rowsToShow(five.subList(0, 2), 9 * 60 + 55, 3) };
        out.append(",\"rows\":[");
        for (int i = 0; i < rows.length; i++) out.append(i == 0 ? "" : ",").append(Arrays.toString(rows[i]).replace(" ", ""));
        // 행 1~5개일 때 드는 높이와, 정한 높이에 드는 가장 많은 행(update240): 바탕 43, 행 47(강의실이 없는 넷째는 28), '외 n개' 23. 아침(다섯 다 남음)과 12:10(둘 남음)
        float[] rowH = { 47, 47, 47, 28, 47 }, roomAt = { 90, 113, 159.9f, 160, 206, 400 };
        int[] fromAt = { 8 * 60, 12 * 60 + 10 };
        out.append("],\"needs\":[");
        for (int i = 0; i < fromAt.length; i++) {
            float[] needs = new float[5];
            for (int k = 0; k < 5; k++) needs[k] = WidgetData.rowsNeed(rowH, WidgetData.rowsToShow(five, fromAt[i], k + 1), 43, 23);
            int[] most = new int[roomAt.length];
            for (int k = 0; k < most.length; k++) most[k] = WidgetData.tallest(needs, roomAt[k]) + 1;
            out.append(i == 0 ? "" : ",").append("[").append(floats(needs)).append(",").append(Arrays.toString(most).replace(" ", "")).append("]");
        }
        out.append("]");
        // 주간 격자: 보일 요일·시각, 겹치는 수업의 줄
        out.append(",\"grid\":{\"days\":").append(WidgetData.dayCount(a)).append(",\"hours\":").append(Arrays.toString(WidgetData.hours(a, 5)).replace(" ", ""));
        List<WidgetData.Lesson> clash = Arrays.asList(lesson(540, 615), lesson(570, 660), lesson(600, 640), lesson(700, 750));
        int[] lane = new int[4], lanes = new int[4];
        WidgetData.laneOf(clash, lane, lanes);
        out.append(",\"lane\":").append(Arrays.toString(lane).replace(" ", "")).append(",\"lanes\":").append(Arrays.toString(lanes).replace(" ", "")).append("}");
        // 보일 시각(update296): 월요일에 이 수업들만 있을 때(분)
        int[][][] hoursAt = { {}, { { 540, 720 } }, { { 500, 590 }, { 600, 675 } }, { { 1110, 1260 } }, { { 1110, 1261 } }, { { 420, 480 }, { 1080, 1081 } }, { { 0, 1440 } } };
        out.append(",\"hours\":[");
        for (int i = 0; i < hoursAt.length; i++) {
            List<List<WidgetData.Lesson>> mondays = new ArrayList<>();
            for (int k = 0; k < 7; k++) mondays.add(new ArrayList<>());
            for (int[] x : hoursAt[i]) mondays.get(0).add(lesson(x[0], x[1]));
            out.append(i == 0 ? "" : ",").append(Arrays.toString(WidgetData.hours(new WidgetData.Term("2026-2", "", "", 20260901, 20261221, mondays, 0), 5)).replace(" ", ""));
        }
        out.append("]");
        // 주간 시간표의 지금 줄(update98): 오늘 열에 그릴 분(-1 은 안 그림), 다음 알람 {울릴 때, 다 그릴 때}(주간 시간표가 놓였을 때)와 놓이지 않았을 때 울릴 때
        String[] nowAt = { "2026-10-26 08:59", "2026-10-26 09:00", "2026-10-26 09:35", "2026-10-27 17:59", "2026-10-26 18:00", "2026-10-31 10:00",
            "2026-12-25 10:00", "2026-08-20 10:00" };
        out.append(",\"nowLine\":[");
        for (int i = 0; i < nowAt.length; i++) {
            Calendar now = when(nowAt[i]);
            out.append(i == 0 ? "" : ",").append(WidgetData.nowLine(d.termOn(now), now, new int[] { 9, 18 }));
        }
        // 빈 시간을 뺀 낮은 위젯(11~16시)에서는 그 안에서만 긋는다
        for (String at : new String[] { "2026-10-26 10:59", "2026-10-26 11:00", "2026-10-26 15:59", "2026-10-26 16:00" }) {
            out.append(",").append(WidgetData.nowLine(d.termOn(when(at)), when(at), new int[] { 11, 16 }));
        }
        // 줄 자리 시각(11/17): 지금과 다음 칸(5분) 사이의 가운데
        String[] shiftAt = { "2026-10-26 09:00", "2026-10-26 09:03", "2026-10-26 14:58", "2026-10-26 08:59", "2026-10-26 23:58" };
        out.append("],\"nowShift\":[");
        for (int i = 0; i < shiftAt.length; i++) {
            Calendar c = WidgetData.nowLineTime(when(shiftAt[i]));
            out.append(i == 0 ? "" : ",").append(q(String.format("%02d:%02d:%02d", c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE), c.get(Calendar.SECOND))));
        }
        String[] tickAt = { "2026-10-26 08:00", "2026-10-26 09:25", "2026-10-26 09:35", "2026-10-26 10:40", "2026-10-26 17:55", "2026-10-26 18:00",
            "2026-10-31 10:00", "2026-12-25 10:00" };
        out.append("],\"tick\":[");
        for (int i = 0; i < tickAt.length; i++) {
            Calendar now = when(tickAt[i]);
            long[] week = d.nextTick(now, true), none = d.nextTick(now, false);
            out.append(i == 0 ? "" : ",").append("[").append(ms(week[0])).append(",").append(ms(week[1])).append(",").append(ms(none[0]))
                .append(",").append(none[0] == none[1]).append("]");
        }
        out.append("]");
        // 다음 수업 위젯의 큰 줄(update70): 그날 첫 수업은 나설 시각, 앞 수업에서는 걷는 분과 앞 건물·늦음, 마지막 수업 중이면 끝 시각, 걷기를 모르면 시작 시각
        String[][] heroAt = { { "monMorning", "2026-10-26 08:00" }, { "monFirst", "2026-10-26 10:00" }, { "monLast", "2026-10-26 11:30" },
            { "winter", "2026-12-25 12:00" } };
        out.append(",\"hero\":{");
        for (int i = 0; i < heroAt.length; i++) {
            String[] p = heroAt[i][1].split("[- :]");
            Calendar now = at(Integer.parseInt(p[0]), Integer.parseInt(p[1]), Integer.parseInt(p[2]), Integer.parseInt(p[3]), Integer.parseInt(p[4]));
            WidgetData.Term t = d.termOn(now);
            out.append(i == 0 ? "" : ",").append(q(heroAt[i][0])).append(":").append(hero(WidgetData.hero(t, WidgetData.next(t, now))));
        }
        List<List<WidgetData.Lesson>> week = new ArrayList<>();
        for (int k = 0; k < 7; k++) week.add(new ArrayList<>());
        week.get(0).add(new WidgetData.Lesson("x", "", "etc", 600, 650, 0, -1, true, 0)); // 강의실 미정: 걷기를 모른다
        WidgetData.Term unknown = new WidgetData.Term("2026-2", "", "", 20260901, 20261221, week, 0);
        Calendar mon = at(2026, 10, 26, 8, 0);
        out.append(",\"unknown\":").append(hero(WidgetData.hero(unknown, WidgetData.next(unknown, mon)))).append("}");
        out.append(",\"buildings\":").append(q(d.home + "|" + a.days.get(0).get(0).b + "|" + a.days.get(0).get(1).b));
        // 누르면 여는 주소: 학기와 요일(월 0 … 일 6). 모르는 꼴은 붙이지 않는다
        String base = "https://x/#tab=mine";
        out.append(",\"url\":[").append(q(WidgetData.openUrl(base, "2026-2", 4))).append(",").append(q(WidgetData.openUrl(base, null, -1)))
            .append(",").append(q(WidgetData.openUrl(base, "2026-X", 7))).append(",").append(q(WidgetData.openUrl(base, "2027-W", 0))).append("]");
        // 수업을 누르면 여는 주소(update77): 학기·시간표 id·항목 열쇠. 열쇠·id 가 이상하면 빼고, 열쇠를 모르면 내 시간표
        out.append(",\"itemUrl\":[").append(q(WidgetData.itemUrl(base, "2026-2", "t1x", "c123"))).append(",")
            .append(q(WidgetData.itemUrl(base, "2026-2", "", "L0440.000600-001"))).append(",").append(q(WidgetData.itemUrl(base, "2026-2", "t1", "")))
            .append(",").append(q(WidgetData.itemUrl(base, null, "bad id", "x y"))).append(",").append(q(WidgetData.itemUrl(base, "2026-2", "a&b", "k1"))).append("]");
        out.append(",\"keys\":[").append(q(a.id)).append(",").append(q(a.days.get(0).get(0).key)).append(",").append(q(a.days.get(0).get(1).key)).append("]");
        // 다음 수업 위젯의 줄(update77 출발 시각 블록): {과목명 두 줄, 강의실, 블록 안 아래 줄, 시각, 작은 블록}
        // 끝 셋은 폭 360 폰의 2×2(177dp, update243)와, 블록 안 아래 줄에 쓸 글이 없을 때
        int[][] rowsAt = { { 220, 100, 1 }, { 186, 100, 1 }, { 170, 100, 1 }, { 150, 100, 1 }, { 120, 100, 1 }, { 110, 100, 1 }, { 186, 130, 1 }, { 240, 130, 1 }, { 177, 100, 1 },
            { 177, 100, 0 }, { 187, 100, 0 } };
        out.append(",\"nextRows\":[");
        for (int i = 0; i < rowsAt.length; i++) {
            boolean[] r = WidgetData.nextRows(rowsAt[i][0], rowsAt[i][1] / 100f, 0, rowsAt[i][2] > 0);
            StringBuilder b = new StringBuilder();
            for (boolean x : r) b.append(x ? '1' : '0');
            out.append(i == 0 ? "" : ",").append(q(b.toString()));
        }
        out.append("]");
        // 머리 띠(update78): 띠 글이 그전 머리 줄 16 보다 높게 나오면 그만큼만 기준을 올린다(낮으면 그대로)
        out.append(",\"nextRowsBand\":[");
        float[][] bandAt = { { 186, 0 }, { 186, 3 }, { 186, -3 }, { 208, 3 }, { 211, 3 } };
        for (int i = 0; i < bandAt.length; i++) {
            boolean[] r = WidgetData.nextRows((int) bandAt[i][0], 1f, bandAt[i][1], true);
            StringBuilder b = new StringBuilder();
            for (boolean x : r) b.append(x ? '1' : '0');
            out.append(i == 0 ? "" : ",").append(q(b.toString()));
        }
        out.append("]");
        // 시각과 강의실을 한 줄로(update245, 디자인 244판): 글자 하나의 폭이 배율이라고 볼 때 폭 limit 에 드는 글과 배율
        out.append(",\"timePlace\":[");
        String[] rooms = { "25동 101-1호", "2동 104-1호, 3동 107호", "61동 320, 102~107, 110호" };
        float[][] limits = { { 22, 21, 15.2f, 14, 10, 9.4f, 8, 7, 2.6f, 1 }, { 22, 19, 13, 9 }, { 19, 16, 14, 8 } };
        for (int i = 0, n = 0; i < rooms.length; i++) {
            for (float limit : limits[i]) {
                WidgetData.CellPlace p = WidgetData.timePlace("11:00", "11:50", rooms[i], (s, scale) -> s.length() * scale <= limit + 0.001f);
                out.append(n++ == 0 ? "" : ",").append(q(p.text + "@" + p.scale));
            }
        }
        out.append("],\"said\":").append(q(WidgetData.said("통계학", "", "11:00~11:50", "25동 101-1호")));
        // 큰 줄 글자 크기(update78·79): 폭 함수·블록 안 폭·작은 블록·높이 한도 → 32(작은 블록 26), 26, 0.5씩 줄여 드는 크기(적어도 12). 높이 한도가 있으면 그 아래(0.5 내림)
        float inf = Float.POSITIVE_INFINITY;
        float[][] sizeAt = { { 80, 100, 0, inf }, { 110, 100, 0, inf }, { 140, 100, 0, inf }, { 80, 100, 1, inf }, { 1000, 100, 0, inf }, { 0, 100, 0, inf },
            { 80, 100, 1, 24.3f }, { 140, 100, 1, 24.3f }, { 80, 100, 1, 5 } };
        out.append(",\"heroSize\":[");
        for (int i = 0; i < sizeAt.length; i++) {
            float w32 = sizeAt[i][0];
            out.append(i == 0 ? "" : ",").append(WidgetData.heroSize(x -> w32 * x / 32, sizeAt[i][1], sizeAt[i][2] > 0, sizeAt[i][3]));
        }
        // 낱말은 수의 반이되 12 아래로는 안 내린다(update79): 수 폭 2.5·sp + 낱말 둘의 폭 2·max(sp/2, 12) 가 70 에 드는 크기
        out.append(",").append(WidgetData.heroSize(x -> 2.5 * x + 2 * x * WidgetData.wordScale((float) x), 70, false, inf)).append("]");
        out.append(",\"wordScale\":[").append(WidgetData.wordScale(32)).append(",").append(WidgetData.wordScale(24)).append(",").append(WidgetData.wordScale(16)).append("]");
        // 머리 띠 위아래 여백(update79): 띠 = 16·f + 12. 줄 18.8(13 이상 한글)·15.2(기본 글꼴)·24(3 에서 멈춤)·글자 크기 1.3 에서 24.4
        out.append(",\"bandPad\":[").append(Math.round(WidgetData.bandPad(18.8f, 1) * 10) / 10.0).append(",").append(Math.round(WidgetData.bandPad(15.2f, 1) * 10) / 10.0)
            .append(",").append(Math.round(WidgetData.bandPad(24, 1) * 10) / 10.0).append(",").append(Math.round(WidgetData.bandPad(24.4f, 1.3f) * 10) / 10.0).append("]");
        // 블록 아래 줄(update78): {아래 글, 지각}. 둘이 들면 둘 다, 넘치면 지각만, 지각도 넘치면 줄째 뺀다
        float[][] lineAt = { { 50, 40, 6, 100 }, { 60, 40, 6, 100 }, { 60, 110, 6, 100 }, { 60, 0, 6, 100 }, { 120, 0, 6, 100 }, { 0, 40, 6, 100 }, { 0, 0, 6, 100 } };
        out.append(",\"heroLine\":[");
        for (int i = 0; i < lineAt.length; i++) {
            boolean[] r = WidgetData.heroLine(lineAt[i][0], lineAt[i][1], lineAt[i][2], lineAt[i][3]);
            out.append(i == 0 ? "" : ",").append(q((r[0] ? "1" : "0") + (r[1] ? "1" : "0")));
        }
        out.append("]");
        // 오늘 수업 행에서 강의실 뒤의 글(update240): 첫 수업, 그다음 수업, 강의실이 없는 첫 수업, 걷기를 모르는 수업
        out.append(",\"rowMore\":[").append(q(WidgetData.rowMore("26동 104호", "10:18 출발", "걷기 12분"))).append(",").append(q(WidgetData.rowMore("1동 303호", "", "걷기 8분")))
            .append(",").append(q(WidgetData.rowMore("", "10:18 출발", "걷기 12분"))).append(",").append(q(WidgetData.rowMore("26동 104호", "", ""))).append("]");
        // 개강 전의 머리(update210): 긴 것부터, 폭에 드는 첫째. 다 안 들면 가장 짧은 것
        out.append(",\"firstFit\":[");
        for (int i = 0; i < 4; i++) {
            int limit = new int[] { 14, 13, 9, 3 }[i];
            out.append(i == 0 ? "" : ",").append(q(WidgetData.firstFit(x -> x.length() <= limit, "첫 수업 9월 1일 (화)", "첫 수업 9월 1일", "9월 1일")));
        }
        // 격자 칸의 강의실(update210): 글자 하나를 10 으로 보고 폭에 맞춘다. 넘치면 0.85배까지 줄이고, 그래도 넘치면 건물만
        Object[][] cellAt = { { "26동 104호", 80 }, { "26동 104호", 77 }, { "26동 104호", 68 }, { "26동 104호", 67 }, { "301동 102-1호", 40 }, { "301동 102-1호", 34 },
            { "301동 102-1호", 33 }, { "글로벌공학교육센터 5층", 60 }, { "중앙도서관", 45 }, { "2동 104-1호, 3동 107호", 60 }, { "2동 104-1호, 3동 107호", 40 }, { "61동 320, 102~107호", 40 } };
        out.append("],\"cellPlace\":[");
        for (int i = 0; i < cellAt.length; i++) {
            int room = (Integer) cellAt[i][1];
            WidgetData.CellPlace x = WidgetData.cellPlace((String) cellAt[i][0], (s, scale) -> s.length() * 10 * scale <= room + 0.01);
            out.append(i == 0 ? "" : ",").append(q(x.text + "@" + x.scale));
        }
        // 동선 지도의 출처 글(update260): 글자 하나를 10 으로 보고 { 폭, 더 줄이지 않을 배율 }에 맞춘다
        float[][] sourceAt = { { 260, 1 }, { 259, 1 }, { 260, 0.5f }, { 247, 0.5f }, { 208, 0.5f }, { 130, 0.5f }, { 129, 0.5f } };
        out.append("],\"mapSource\":[");
        for (int i = 0; i < sourceAt.length; i++) {
            float room = sourceAt[i][0];
            WidgetData.CellPlace x = WidgetData.mapSource("© 국토지리정보원\u2002 © OpenStreetMap", sourceAt[i][1], (s, scale) -> s.length() * 10 * scale <= room + 0.01);
            out.append(i == 0 ? "" : ",").append(q(x.text.replace("\n", " / ") + "@" + Math.round(x.scale * 100)));
        }
        out.append("]");
        // 위젯 테마(update78): 이벤트 테마 기간(기기 날짜, 그 해에 끄지 않았으면) → 고른 라이트·다크 → 기본(기기 설정). 0 기본, 1 라이트, 2 다크, 3 크리스마스
        String[] themeData = { "", "\"scheme\":\"light\",", "\"scheme\":\"dark\",\"themeOff\":\"xmas-2026\",", "\"scheme\":\"auto\",\"themeOff\":\"xmas-2025\"," };
        Calendar[] themeAt = { at(2026, 11, 30, 23, 59), at(2026, 12, 1, 0, 0), at(2026, 12, 31, 23, 59), at(2027, 1, 1, 0, 0), at(2027, 12, 15, 9, 0) };
        out.append(",\"theme\":[");
        for (int i = 0; i < themeData.length; i++) {
            WidgetData x = WidgetData.parse("{\"v\":1," + themeData[i] + "\"terms\":[]}");
            StringBuilder b = new StringBuilder();
            for (Calendar when : themeAt) b.append(x.theme(when));
            out.append(i == 0 ? "" : ",").append(q(x.scheme + ":" + b));
        }
        out.append("],\"themes\":").append(q(WidgetData.THEMES.length + ":" + String.join("/", WidgetData.THEMES[0])));
        out.append(",\"bigPart\":[").append(Arrays.toString(WidgetData.bigPart("10:18 출발", "10:18")).replace(" ", "")).append(",")
            .append(Arrays.toString(WidgetData.bigPart("걷기 12분", "12")).replace(" ", "")).append(",")
            .append(String.valueOf(WidgetData.bigPart("10:18 출발", ""))).append("]");
        // 주간 격자의 칸 자리(그림과 누르는 칸이 같은 셈): 월요일 두 수업, dp(1)와 화소(2배)
        int[] aHours = WidgetData.hours(a, 5);
        WidgetData.WeekGrid g1 = new WidgetData.WeekGrid(a, aHours, 300, 280, 1, 1), g2 = new WidgetData.WeekGrid(a, aHours, 600, 560, 2, 1);
        List<WidgetData.Lesson> mo = a.days.get(0);
        int[] mLane = new int[mo.size()], mLanes = new int[mo.size()];
        WidgetData.laneOf(mo, mLane, mLanes);
        out.append(",\"boxes\":[").append(floats(g1.box(0, mo.get(0), mLane[0], mLanes[0]))).append(",").append(floats(g1.box(0, mo.get(1), mLane[1], mLanes[1])))
            .append(",").append(floats(g2.box(0, mo.get(1), mLane[1], mLanes[1]))).append("],\"weekFont\":[").append(WidgetData.weekFont(0.7f)).append(",")
            .append(WidgetData.weekFont(1f)).append(",").append(WidgetData.weekFont(2f)).append("]");
        // 과목명 끝 번호 붙이기(앱 화면의 glueTail 과 같다): 앞 낱말과 번호가 한 줄(여기서는 글자 수)에 들면 U+00A0, 아니면 그대로
        Object[][] glue = { { "대학 글쓰기 1", 9 }, { "대학 글쓰기 1", 4 }, { "화학", 9 }, { "수학 100", 9 }, { "English II", 20 },
            { "Data Science A", 20 }, { "수학 및 연습 \u2161", 20 }, { "1", 9 }, { "물리학실험 2", 9 } };
        List<String> asked = new ArrayList<>();
        out.append(",\"glue\":[");
        for (int i = 0; i < glue.length; i++) {
            int limit = (Integer) glue[i][1];
            String got = WidgetData.glueTail((String) glue[i][0], s -> { asked.add(s); return s.length() <= limit; });
            out.append(i == 0 ? "" : ",").append(q(got.replace("\u00A0", "~")));
        }
        out.append("],\"asked\":").append(q(asked.isEmpty() ? "" : asked.get(0)));
        // 동선 지도 위젯(update71): 그날 걷는 구간·핀·걷기 합
        List<WidgetData.Lesson> monday = a.days.get(0);
        out.append(",\"legs\":").append(legs(WidgetData.legs(monday, d.home))).append(",\"stops\":").append(stops(WidgetData.stops(monday, d.home)))
            .append(",\"dayWalk\":").append(WidgetData.dayWalk(monday));
        List<WidgetData.Lesson> mixed = Arrays.asList(placed("X", 5), placed("", -1), placed("X", 0), placed("Y", 7));
        out.append(",\"mixedLegs\":[").append(legs(WidgetData.legs(mixed, "H"))).append(",").append(legs(WidgetData.legs(mixed, "")))
            .append(",").append(legs(WidgetData.legs(mixed, "X"))).append("],\"mixedStops\":[").append(stops(WidgetData.stops(mixed, "H")))
            .append(",").append(stops(WidgetData.stops(mixed, "X"))).append("],\"mixedWalk\":").append(WidgetData.dayWalk(mixed));
        // 자료 읽기: 작은 바탕·건물·길. 한쪽 방향 길은 거꾸로, 없는 길은 곧게, 자리도 모르면 null. 옛 등고선 칸(contour)은 읽지 않고 넘어간다(update88)
        RouteMap tiny = RouteMap.parse("{\"area\":{\"building\":[[5,\"_p~iF~ps|U_ulL~ugC\"]]},\"line\":{\"road\":[[\"service\",\"_p~iF~ps|U\"]]},"
            + "\"contour\":{\"index\":[[50,\"_p~iF~ps|U\"]]}}", "{\"buildings\":{\"A\":[\"a\",38.5,-120.2],\"B\":[\"b\",40.7,-120.95],\"C\":[\"c\",null,null]}}",
            "{\"paths\":{\"A|B\":\"_p~iF~ps|U_ulLnnqC_mqNvxq`@\"}}");
        double[] ab = tiny.path("A", "B"), ba = tiny.path("B", "A"), ac = tiny.path("A", "C"), bq = tiny.path("B", "Q");
        out.append(",\"tiny\":{\"areas\":").append(tiny.areas.get("building").size()).append(",\"lines\":").append(tiny.lines.get("road").size())
            .append(",\"where\":").append(tiny.where.size())
            .append(",\"ab\":").append(ab.length / 2).append(",\"abFirst\":[").append(RouteMap.lat(ab[1])).append(",").append(ab[0] * 360 - 180).append("]")
            .append(",\"baFirst\":[").append(RouteMap.lat(ba[1])).append(",").append(ba[0] * 360 - 180).append("]")
            .append(",\"straight\":").append(bq == null ? "null" : String.valueOf(bq.length)).append(",\"noC\":").append(ac == null ? "null" : "1");
        double[] fit = RouteMap.fit(new double[] { 0.1, 0.1, 0.2, 0.3 }, 200, 100, new double[] { 10, 10, 10, 20 }, 1e9);
        double[] capped = RouteMap.fit(new double[] { 0.5, 0.5, 0.5, 0.5 }, 200, 100, new double[] { 10, 10, 10, 20 }, 1000);
        out.append(",\"fit\":[").append(fit[0]).append(",").append(0.15 * fit[0] - fit[1]).append(",").append(0.2 * fit[0] - fit[2]).append("]")
            .append(",\"capped\":[").append(capped[0]).append(",").append(0.5 * capped[0] - capped[1]).append(",").append(0.5 * capped[0] - capped[2]).append("]}");
        out.append(",\"offset\":[").append(floats(RouteMap.offset(new float[] { 0, 0, 10, 0, 10, 10 }, 7, 0.5f))).append(",")
            .append(floats(RouteMap.offset(new float[] { 0, 0, 10, 0, 0, 0 }, 7, 0.5f))).append(",")
            .append(floats(RouteMap.offset(new float[] { 0, 0, 0.2f, 0, 10, 0 }, 7, 0.5f))).append(",")
            .append(floats(RouteMap.offset(new float[] { 5, 5 }, 7, 0.5f))).append("]");
        // 직접 넣은 일정의 장소 글(건물 없이 적은 곳, update148)은 걷기의 출발 자리가 아니다: A동 → '카페' → B동 이면 B동은 A동에서
        List<WidgetData.Lesson> free = new ArrayList<>();
        free.add(new WidgetData.Lesson("a", "A동 104호", "etc", 540, 600, 0, 5, true, 0, "A", -1));
        free.add(new WidgetData.Lesson("카페 모임", "카페", "etc", 610, 640, 0, -1, false, 0, "", -1));
        free.add(new WidgetData.Lesson("b", "B동 1호", "etc", 660, 720, 0, 8, false, 0, "B", -1));
        List<WidgetData.Lesson> old = new ArrayList<>(); // b 를 넣기 전 옛 자료: 강의실 표기로 본다
        old.add(new WidgetData.Lesson("a", "A동 104호", "etc", 540, 600, 0, 5, true, 0));
        old.add(new WidgetData.Lesson("b", "B동 1호", "etc", 660, 720, 0, 8, false, 0));
        out.append(",\"placedFree\":[").append(q(WidgetData.buildingPart(WidgetData.placedBefore(free, free.get(2)).place))).append(",")
            .append(q(WidgetData.buildingPart(WidgetData.placedBefore(old, old.get(1)).place))).append(",")
            .append(WidgetData.placedBefore(free, free.get(1)) == free.get(0)).append("]");
        if (args.length >= 4) out.append(",\"real\":").append(real(args[1], args[2], args[3]));
        // 깨진 자료는 읽지 않는다
        String[] bad = { "", "{}", "[]", "{\"v\":0,\"terms\":[]}", "{\"v\":1,\"terms\":[", "{\"v\":1,\"terms\":[{\"from\":\"2026-9-1\",\"to\":\"2026-12-21\",\"days\":[]}]}" };
        out.append(",\"bad\":[");
        for (int i = 0; i < bad.length; i++) {
            WidgetData x = WidgetData.parse(bad[i]);
            out.append(i == 0 ? "" : ",").append(x == null ? "null" : String.valueOf(x.terms.size()));
        }
        out.append("]}");
        new PrintStream(System.out, true, "UTF-8").println(out); // 윈도의 기본 글자판과 상관없이 UTF-8
    }
}
