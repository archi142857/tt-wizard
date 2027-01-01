package com.ttwizard.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.text.style.RelativeSizeSpan;
import android.util.DisplayMetrics;
import android.util.SizeF;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BiPredicate;
import java.util.function.Predicate;

/**
 * 홈 화면 위젯의 화면(RemoteViews) — 백엔드 세션(10/30). 무엇을 보일지는 WidgetData, 언제 다시 그릴지는 WidgetUpdater.
 *   다음 수업(2×2)   다음 수업(지금 수업 중이면 그다음)의 이름·시각·강의실과, 아래에 크게 나설 시각(그날 첫 수업: 출발 지점에서)이나 앞 수업에서
 *                    걷는 분·지각(WidgetData.hero). 오늘이 끝났으면 다음 수업 날의 첫 수업(내일·요일·날짜), 개강 전이면 '첫 수업 · 9월 1일 (화)'.
 *   오늘 수업(4×2~)  오늘 수업 행(높이만큼: 행 수마다 한 벌씩 넘기고 런처가 고른다. 끝난 수업은 흐리게, 지금 수업에 '지금'). 넘치면 '외 n개'. 수업이 없는 날은 다음 수업 한 줄.
 *   주간 시간표(4×4) 대표 시간표 한 주 그림(WeekBitmap, 라이트·다크 두 장). 시간이 정해지지 않은 강의는 격자 아래에 한 줄씩(update277).
 *   동선 지도(4×2~)  그날(오늘 수업이 끝났으면 다음 수업 날) 걷는 길과 수업 핀(DayMapBitmap, 라이트·다크 두 장), 머리에 그날 걷기 합(update71).
 * 보일 수업이 없으면 머리 줄 아래 가운데에 빈 상태(widget_empty: 아이콘, 한 문장, 다음 수업 줄이나 '내 시간표 열기').
 * 누르면 앱(AppActivity 에 주소를 넘긴다: native.js 의 launchUrl·'ttw:open-url' 로 화면에 간다. 런처 별칭이 아니라 계절 아이콘과 상관없다). 다음 수업·오늘 수업은 그 요일 동선 지도
 * (주소의 route, WidgetData.openUrl)이고 동선 지도는 그 지도의 요일, 주간 시간표는 내 시간표.
 * 수업을 누르면(update77) 그 수업의 항목 시트: 다음 수업의 수업 줄, 오늘 수업의 행, 주간 시간표의 칸과 그 아래의 줄(안드로이드 12 이상) → WidgetData.itemUrl.
 * 맨 위는 머리 띠(update78, 디자인 106판: 앱 테마의 bg 단색에 제목 13 굵게, 오른쪽 흐린 글 12), 그 아래 몸(card).
 * 색은 앱 테마의 한 벌(update78, 11/2 사용자: "색깔이 테마에 맞춰서 바뀌게", WidgetData.theme)이고 XML 이 정한다. 코드는 색을 숫자로 넣지 않는다:
 *   기본(기기 설정)      layout(-night)·values(-night)/colors.xml. 기기 테마가 바뀌면 런처가 다시 펼칠 때 맞는다(그림은 라이트·다크 두 장)
 *   라이트·다크·크리스마스 그 한 벌의 레이아웃(scripts/widget_themes.py 가 만든 widget_*_light·_dark·_xmas)과 그 한 벌의 그림 한 장
 * 한 벌마다 레이아웃이 따로라 테마를 바꾸면 런처가 새로 펼친다(같은 레이아웃이면 전 화면 위에 바꿈만 얹는다: 아래 reset).
 */
final class WidgetViews {

    /** 위젯을 누르면 여는 주소의 앞(화면이 '#tab=mine' 을 보고 내 시간표로 간다. 뒤에 sem·route 를 붙인다: WidgetData.openUrl) */
    static final String OPEN_URL = "https://archi142857.github.io/tt-wizard/#tab=mine";

    // 한 벌(WidgetData.DEVICE·LIGHT·DARK·XMAS)마다의 레이아웃과 그림. 첫째 줄 차례는 WidgetUpdater 의 NEXT·TODAY·WEEK·MAP
    private static final int[][] LAYOUTS = {
        { R.layout.widget_next, R.layout.widget_next_light, R.layout.widget_next_dark, R.layout.widget_next_xmas },
        { R.layout.widget_today, R.layout.widget_today_light, R.layout.widget_today_dark, R.layout.widget_today_xmas },
        { R.layout.widget_week, R.layout.widget_week_light, R.layout.widget_week_dark, R.layout.widget_week_xmas },
        { R.layout.widget_map, R.layout.widget_map_light, R.layout.widget_map_dark, R.layout.widget_map_xmas },
    };
    private static final int[] ROWS = { R.layout.widget_today_row, R.layout.widget_today_row_light, R.layout.widget_today_row_dark, R.layout.widget_today_row_xmas };
    private static final int[] PAST_ROWS = {
        R.layout.widget_today_row_past, R.layout.widget_today_row_past_light, R.layout.widget_today_row_past_dark, R.layout.widget_today_row_past_xmas,
    };
    private static final int[] ROUTE_ICONS = { R.drawable.widget_ic_route, R.drawable.widget_ic_route_light, R.drawable.widget_ic_route_dark, R.drawable.widget_ic_route_xmas };
    private static final int[][] ITEM_MARKS = {
        { R.drawable.widget_mark_item0, R.drawable.widget_mark_item1, R.drawable.widget_mark_item2, R.drawable.widget_mark_item3,
            R.drawable.widget_mark_item4, R.drawable.widget_mark_item5, R.drawable.widget_mark_item6, R.drawable.widget_mark_item7 },
        { R.drawable.widget_mark_item0_light, R.drawable.widget_mark_item1_light, R.drawable.widget_mark_item2_light, R.drawable.widget_mark_item3_light,
            R.drawable.widget_mark_item4_light, R.drawable.widget_mark_item5_light, R.drawable.widget_mark_item6_light, R.drawable.widget_mark_item7_light },
        { R.drawable.widget_mark_item0_dark, R.drawable.widget_mark_item1_dark, R.drawable.widget_mark_item2_dark, R.drawable.widget_mark_item3_dark,
            R.drawable.widget_mark_item4_dark, R.drawable.widget_mark_item5_dark, R.drawable.widget_mark_item6_dark, R.drawable.widget_mark_item7_dark },
        { R.drawable.widget_mark_item0_xmas, R.drawable.widget_mark_item1_xmas, R.drawable.widget_mark_item2_xmas, R.drawable.widget_mark_item3_xmas,
            R.drawable.widget_mark_item4_xmas, R.drawable.widget_mark_item5_xmas, R.drawable.widget_mark_item6_xmas, R.drawable.widget_mark_item7_xmas },
    };
    // 교과구분 표시(전필·전선·교양·기타, WeekBitmap.clsIndex 차례)
    private static final int[][] CLS_MARKS = {
        { R.drawable.widget_mark_req, R.drawable.widget_mark_elec, R.drawable.widget_mark_gen, R.drawable.widget_mark_etc },
        { R.drawable.widget_mark_req_light, R.drawable.widget_mark_elec_light, R.drawable.widget_mark_gen_light, R.drawable.widget_mark_etc_light },
        { R.drawable.widget_mark_req_dark, R.drawable.widget_mark_elec_dark, R.drawable.widget_mark_gen_dark, R.drawable.widget_mark_etc_dark },
        { R.drawable.widget_mark_req_xmas, R.drawable.widget_mark_elec_xmas, R.drawable.widget_mark_gen_xmas, R.drawable.widget_mark_etc_xmas },
    };

    // 크리스마스 트리 자리의 점(디자인 157판, update142): 별·잎 1~6·줄기(WidgetData.TREE 차례). 크리스마스 한 벌에만 있다(scripts/widget_themes.py 가 만든다)
    private static final int[] TREE_MARKS = {
        R.drawable.widget_mark_tree_star_xmas, R.drawable.widget_mark_tree_leaf_1_xmas, R.drawable.widget_mark_tree_leaf_2_xmas, R.drawable.widget_mark_tree_leaf_3_xmas,
        R.drawable.widget_mark_tree_leaf_4_xmas, R.drawable.widget_mark_tree_leaf_5_xmas, R.drawable.widget_mark_tree_leaf_6_xmas, R.drawable.widget_mark_tree_trunk_xmas,
    };

    private WidgetViews() {}

    static RemoteViews build(Context c, int kind, WidgetData d, Calendar now, Bundle options) {
        int theme = d == null ? WidgetData.DEVICE : d.theme(now); // 자료가 아직 없으면 기기 설정
        if (kind == WidgetUpdater.NEXT) return next(c, d, now, options, theme);
        if (kind == WidgetUpdater.TODAY) return today(c, d, now, options, theme);
        if (kind == WidgetUpdater.MAP) return map(c, d, now, options, theme);
        return week(c, d, now, options, theme);
    }

    // 런처는 같은 레이아웃이면 전에 펼친 화면을 버리지 않고 이번 RemoteViews 의 바꿈만 그 위에 다시 얹는다(AppWidgetHostView 의 재사용, update69).
    // 그래서 그릴 때마다 바뀔 수 있는 보이기는 먼저 레이아웃의 처음 모양으로 되돌린다. 안 그러면 '자료가 아직 없어요' 같은 글이 수업이 들어온 뒤에도 남는다.
    // 아래 둘은 레이아웃 XML 의 처음 보이기와 같아야 한다(tests/test_widgets.py 가 한 벌마다 견준다). 주간의 w_grid_light·dark 는 layout(-night) 이 정하므로 넣지 않는다
    static final int[] NEXT_SHOWN = { R.id.w_body, R.id.w_time, R.id.w_place, R.id.w_hero, R.id.w_hero_line, R.id.w_hero_sub };
    static final int[] NEXT_HIDDEN = { R.id.w_mark, R.id.w_late, R.id.w_empty, R.id.w_msg_sub, R.id.w_action };
    static final int[] TODAY_SHOWN = { R.id.w_rows };
    static final int[] TODAY_HIDDEN = { R.id.w_sub, R.id.w_empty, R.id.w_msg_sub, R.id.w_action };
    static final int[] WEEK_SHOWN = { R.id.w_grid };
    static final int[] WEEK_HIDDEN = { R.id.w_empty, R.id.w_msg_sub, R.id.w_action };
    static final int[] MAP_SHOWN = { R.id.w_map, R.id.w_sum };
    static final int[] MAP_HIDDEN = { R.id.w_empty, R.id.w_msg_sub, R.id.w_action };

    private static void reset(RemoteViews v, int[] shown, int[] hidden) {
        for (int id : shown) v.setViewVisibility(id, View.VISIBLE);
        for (int id : hidden) v.setViewVisibility(id, View.GONE);
    }

    /** 런처가 알려 주는 크기(size)가 위젯이 실제로 받는 자리보다 클 수 있는 만큼(dp). 안드로이드 17 의 기본 런처에서 4쯤이었다(QA 12/18, 12/24) */
    private static final int SLACK = 4;

    /** 위젯이 지금 받은 크기(dp, {폭, 높이}): 세로 화면은 최소 폭·최대 높이, 가로 화면은 최대 폭·최소 높이(AppWidgetManager 설명). 모르면 w0·h0 */
    private static int[] size(Context c, Bundle options, int w0, int h0) {
        boolean land = c.getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        int w = options == null ? 0 : options.getInt(land ? AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH : AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
        int h = options == null ? 0 : options.getInt(land ? AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT : AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        return new int[] { w > 0 ? w : w0, h > 0 ? h : h0 };
    }

    /** 기기 글자 크기(작게 해도 1로 본다: 자리를 셀 때 넉넉하게) */
    private static float font(Context c) {
        return Math.max(1f, c.getResources().getConfiguration().fontScale);
    }

    /** 위젯 글의 폭을 기기 글꼴로 잰다(화소. 크기는 sp 라 기기 글자 크기를 따른다): 큰 줄 맞추기, 아래 줄 덩이 빼기(update78) */
    private static final class Measure {
        private final DisplayMetrics m;
        private final TextPaint p = new TextPaint(Paint.ANTI_ALIAS_FLAG);

        Measure(Context c) {
            m = c.getResources().getDisplayMetrics();
        }

        TextPaint paint(float sp, boolean bold) {
            p.setTextSize(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, sp, m));
            p.setTypeface(bold ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
            p.setFontFeatureSettings(null);
            return p;
        }

        float width(String s, float sp, boolean bold) {
            return s == null || s.isEmpty() ? 0 : paint(sp, bold).measureText(s);
        }

        /** 글을 그 배율로 줄여 쓰면 폭 room(px)에 드는지(WidgetData.cellPlace, timePlace). sp = 줄이지 않은 크기 */
        BiPredicate<String, Float> fits(float sp, float room) {
            return (x, scale) -> width(x, sp * scale, false) <= room;
        }

        /** 큰 줄(TTWWidget.Hero: 굵게, 자릿수 맞춤)의 폭: 수는 sp, 나머지 낱말은 그 반이되 12 아래로는 안 내린다(bigLine 과 같다: WidgetData.wordScale) */
        float big(String text, String number, float sp) {
            int[] at = WidgetData.bigPart(text, number);
            TextPaint q = paint(sp, true);
            q.setFontFeatureSettings("tnum");
            if (at == null) return q.measureText(text);
            float w = q.measureText(text, at[0], at[1]);
            q.setTextSize(q.getTextSize() * WidgetData.wordScale(sp));
            return w + q.measureText(text, 0, at[0]) + q.measureText(text, at[1], text.length());
        }

        /** 큰 줄 한 줄의 높이(dp)를 글자 크기 1sp 마다: 기본 글꼴(숫자) 굵게의 줄 높이. 낱말은 반 크기라 줄 높이를 정하지 않는다 */
        float bigLinePerSp() {
            Paint.FontMetricsInt fm = paint(26, true).getFontMetricsInt();
            return dp(fm.descent - fm.ascent) / 26f;
        }

        float px(float dp) {
            return dp * m.density;
        }

        float dp(float px) {
            return px / m.density;
        }
    }

    /** 한 줄 글의 폭(dp, 기기 글꼴과 글자 크기로 잰다) */
    static float widthDp(Context c, String text, float sp) {
        Measure me = new Measure(c);
        return me.dp(me.width(text, sp, false));
    }

    /**
     * 한 줄 글이 위젯 TextView 에서 차지하는 높이(dp, 기기 글꼴로 잰다). pad = 글자 위아래 여백(includeFontPadding)을 둔 글인지.
     * 안드로이드 13 이상은 한글 같은 대체 글꼴의 줄 높이까지 따른다(TextView 의 fallbackLineSpacing 이 한 줄 글에도 걸린다). 그 아래는 기본 글꼴의 줄 높이
     */
    static float lineDp(Context c, String text, float sp, boolean bold, boolean pad) {
        Measure me = new Measure(c);
        TextPaint p = me.paint(sp, bold);
        if (Build.VERSION.SDK_INT >= 33 && text != null && !text.isEmpty()) return me.dp(Api33.lineHeight(text, p, pad));
        Paint.FontMetricsInt fm = p.getFontMetricsInt();
        return me.dp(pad ? fm.bottom - fm.top : fm.descent - fm.ascent);
    }

    /**
     * 머리 띠(update78)를 16·f + 12 높이(글자 크기 1 에서 28)로 둔다(update79, 디자인 108판): 띠 글(TTWWidget.BandTitle: 13 굵게, 글자 위아래 여백 없음) 한 줄을
     * 기기 글꼴로 재어 위아래 여백을 정하고(WidgetData.bandPad: 안드로이드 13 이상의 한글은 줄이 19 안팎이라 여백이 4.5 안팎, 3 아래로는 안 줄인다) 좌우는 sideDp
     * (12, 주간·동선 지도 10). 그 띠의 높이(dp)를 돌려준다: 몸에 남는 높이를 셀 때 쓴다(v 가 null 이면 재기만 한다)
     */
    private static float band(Context c, RemoteViews v, String title, int sideDp) {
        float line = lineDp(c, title, 13, true, false), padV = WidgetData.bandPad(line, font(c));
        int side = px(c, sideDp), top = px(c, padV);
        if (v != null) v.setViewPadding(R.id.w_band, side, top, side, top);
        return line + 2 * top / c.getResources().getDisplayMetrics().density;
    }

    // ------------------------------------------------------------ 다음 수업

    static RemoteViews next(Context c, WidgetData d, Calendar now, Bundle options, int theme) {
        RemoteViews v = new RemoteViews(c.getPackageName(), LAYOUTS[WidgetUpdater.NEXT][theme]);
        reset(v, NEXT_SHOWN, NEXT_HIDDEN);
        WidgetData.Term t = d == null ? null : d.termOn(now);
        String problem = problem(c, d, t, R.string.w_untimed);
        WidgetData.Next n = problem == null ? WidgetData.next(t, now) : null;
        v.setOnClickPendingIntent(android.R.id.background, open(c, t, n == null ? -1 : WidgetData.weekday(n.day)));
        if (n == null) {
            String label = t != null ? t.label : c.getString(R.string.widget_next_name);
            v.setTextViewText(R.id.w_caption, label);
            band(c, v, label, 12);
            v.setViewVisibility(R.id.w_body, View.GONE);
            empty(v, problem != null ? problem : c.getString(R.string.w_term_over), "", problem != null && d != null); // 학기의 남은 날에 수업이 없다
            return v;
        }
        WidgetData.Lesson l = n.lesson;
        WidgetData.Hero hero = WidgetData.hero(t, n);
        String big, number, small = "";
        switch (hero.kind) {
            case WidgetData.Hero.LEAVE:
                number = WidgetData.hm(hero.minute);
                big = c.getString(R.string.w_hero_leave, number);
                small = c.getString(R.string.w_walk, hero.walk);
                break;
            case WidgetData.Hero.WALK:
                number = String.valueOf(hero.walk);
                big = c.getString(R.string.w_walk, hero.walk);
                small = hero.from.isEmpty() ? "" : c.getString(R.string.w_from, hero.from);
                break;
            case WidgetData.Hero.END:
                number = WidgetData.hm(hero.minute);
                big = c.getString(R.string.w_hero_end, number);
                small = c.getString(R.string.w_last);
                break;
            default:
                number = WidgetData.hm(hero.minute);
                big = c.getString(R.string.w_hero_start, number);
        }
        String lateText = hero.late > 0 ? c.getString(R.string.w_late, hero.late) : "";
        // 자리(update70 출발 줄을 크게, update77 출발 시각 블록): 높이(dp)가 모자라면 덜 중요한 줄부터 뺀다. 과목명 두 줄 → 한 줄 → 강의실 줄(시각과 한 줄로, update243) →
        // 블록 안 아래 줄 → 시각 줄, 그래도 모자라면 블록을 줄인다. 머리 띠와 블록은 늘 둔다(언제 나서는지가 이 위젯의 일이다). 기준은 WidgetData.nextRows.
        // 머리 띠(update78)는 그전 위 여백과 머리 줄 자리(16·f + 12)라 기준이 그대로다(update79: 띠를 그 높이로 둔다. 그래도 높아지면 그만큼만 올린다)
        int[] wh = size(c, options, 110, 110);
        int w = wh[0] - SLACK;
        float f = font(c);
        String caption = caption(c, t, n, now, px(c, w - 24 - 14 - 1)); // 띠 좌우 12, 점과 그 띄움 14, 1: 잰 폭과 그린 폭의 작은 차이
        float bandH = band(c, v, caption, 12);
        boolean[] rows = WidgetData.nextRows(wh[1], f, bandH - (16 * f + 12), !small.isEmpty() || !lateText.isEmpty());
        boolean twoLines = rows[0], place = rows[1] && !l.place.isEmpty(), sub = rows[2], time = rows[3], compact = rows[4];
        v.setOnClickPendingIntent(R.id.w_lecture, openItem(c, t, l)); // 수업 줄은 그 수업의 항목 시트, 나머지(블록 포함)는 그 요일 동선 지도
        v.setTextViewText(R.id.w_caption, caption);
        v.setViewVisibility(R.id.w_mark, View.VISIBLE);
        v.setImageViewResource(R.id.w_mark, mark(d, l, theme)); // 점(8)은 그림, 둘레의 card 1 테두리는 바탕(widget_dot_ring)
        v.setInt(R.id.w_name, "setMaxLines", twoLines ? 2 : 1);
        v.setTextViewText(R.id.w_name, twoLines ? WidgetData.glueTail(l.name, titleFits(c, w - 24)) : l.name);
        Measure me = new Measure(c);
        float line = me.px(w - 24 - 1);
        String start = WidgetData.hm(l.start), end = WidgetData.hm(l.end), range = start + "~" + end;
        if (time) write(v, R.id.w_time, 13, place || l.place.isEmpty() ? new WidgetData.CellPlace(range, 1) : WidgetData.timePlace(start, end, l.place, me.fits(13, line)));
        else v.setViewVisibility(R.id.w_time, View.GONE);
        if (place) write(v, R.id.w_place, 13, WidgetData.cellPlace(l.place, me.fits(13, line)));
        else v.setViewVisibility(R.id.w_place, View.GONE);
        // 스크린리더는 자리가 모자라 뺀 줄까지 읽는다(update243, QA 12/25: 강의실과 지각이 빠졌으면 읽지도 않았다)
        v.setContentDescription(R.id.w_lecture, WidgetData.said(l.name, range, l.place));
        v.setContentDescription(R.id.w_block, WidgetData.said(big, small, lateText));
        // 블록 가운데 큰 줄: 시각·분은 32(낮으면 26), '출발'·'걷기'·'분' 같은 낱말은 그 반(update77, 사용자 11/2 "시간을 좀 더 가운데에 큼지막하게").
        // 말줄임하지 않고 블록 안 폭(위젯 폭 − 몸 좌우 24 − 블록 안 16)에 맞춰 줄인다(update78, 디자인 106판: '10:1…' 처럼 잘린 시각은 틀린 시각으로 읽힌다).
        // 작은 블록은 높이에도 맞춘다(update79, 디자인 108판: 블록 아래가 좌우와 같은 12 로 남는 데까지 26 에서 줄인다. 옛 런처 2×2 의 110dp 에서 7~8 이던 것)
        float room = me.px(w - 24 - 16 - 2); // 2: 잰 폭과 그린 폭의 작은 차이
        float maxSp = Float.POSITIVE_INFINITY;
        if (compact) { // 띠, 과목명 한 줄(그 위 4), 블록 위 띄움 4, 블록 안 위아래 5씩, 아래 여백 12 를 빼고 남는 높이가 큰 줄 한 줄
            float left = wh[1] - bandH - 4 - lineDp(c, l.name, 16, true, true) - 4 - 10 - 12;
            maxSp = Math.max(0, left) / me.bigLinePerSp();
        }
        final String bigText = big, num = number;
        float heroSp = WidgetData.heroSize(s -> me.big(bigText, num, (float) s), room, compact, maxSp);
        v.setTextViewText(R.id.w_hero, bigLine(big, number, heroSp));
        v.setTextViewTextSize(R.id.w_hero, TypedValue.COMPLEX_UNIT_SP, heroSp);
        int padH = px(c, 8), padV = px(c, compact ? 5 : 8);
        v.setViewPadding(R.id.w_block, padH, padV, padH, padV);
        // 블록 아래 줄(13): 폭이 모자라면 '25동에서'를 빼고 '5분 지각'만, 그래도 넘치면 줄째 뺀다(update78). 높이가 모자라면(sub 가 거짓) 처음부터 없다
        boolean[] under = sub ? WidgetData.heroLine(me.width(small, 13, false), me.width(lateText, 13, true), me.px(6), room) : new boolean[] { false, false };
        if (under[0]) v.setTextViewText(R.id.w_hero_sub, small);
        else v.setViewVisibility(R.id.w_hero_sub, View.GONE);
        if (under[1]) {
            v.setViewVisibility(R.id.w_late, View.VISIBLE);
            v.setTextViewText(R.id.w_late, lateText);
        }
        if (!under[0] && !under[1]) v.setViewVisibility(R.id.w_hero_line, View.GONE); // 아래 줄이 없으면 그 띄움도 뺀다(블록 위아래 여백이 같게)
        return v;
    }

    /**
     * 큰 줄 글: number(시각·분)만 큰 글자 그대로 두고 나머지 낱말은 반 크기(RelativeSizeSpan. 위젯 글은 한 줄이라 글자 밑선이 맞는다).
     * 큰 줄을 sp 로 줄였을 때 낱말은 12 아래로는 안 내린다(update79, WidgetData.wordScale)
     */
    static CharSequence bigLine(String text, String number, float sp) {
        int[] at = WidgetData.bigPart(text, number);
        if (at == null) return text;
        float scale = WidgetData.wordScale(sp);
        SpannableString s = new SpannableString(text);
        if (at[0] > 0) s.setSpan(new RelativeSizeSpan(scale), 0, at[0], Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        if (at[1] < text.length()) s.setSpan(new RelativeSizeSpan(scale), at[1], text.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        return s;
    }

    private static int px(Context c, float dp) {
        return Math.round(dp * c.getResources().getDisplayMetrics().density);
    }

    /** 다음 수업 위젯의 머리(room 은 그 자리의 폭, 화소): 다음 수업, 지금 수업, 내일, 월요일, 11월 9일 (월). 개강 전에는 첫 수업 9월 1일 (화) */
    private static String caption(Context c, WidgetData.Term t, WidgetData.Next n, Calendar now, float room) {
        if (n.kind == WidgetData.Next.TODAY) return c.getString(R.string.w_next);
        if (n.kind == WidgetData.Next.NOW) return c.getString(R.string.w_now);
        if (WidgetData.ymd(now) < t.start) return firstClass(c, R.string.w_term_start, n.day, room);
        return when(c, n);
    }

    /**
     * 개강 전의 머리(update210, 디자인 207판): 그 시간표의 첫 수업 날이다(개강일이 아닐 수 있어 '개강'이라 쓰지 않는다).
     * 폭이 모자라면 (요일), 앞 낱말 차례로 뺀다. … 로 잘린 날짜는 다른 날로 읽힌다
     */
    private static String firstClass(Context c, int text, Calendar day, float room) {
        Measure me = new Measure(c);
        String md = monthDay(c, day);
        return WidgetData.firstFit(s -> me.width(s, 13, true) <= room, c.getString(text, date(c, day)), c.getString(text, md), md);
    }

    /** 다음 수업 날: 내일, 월요일(일주일 안), 11월 9일 (월) */
    private static String when(Context c, WidgetData.Next n) {
        if (n.daysAhead == 1) return c.getString(R.string.w_tomorrow);
        if (n.daysAhead < 7) return c.getResources().getStringArray(R.array.w_days)[WidgetData.weekday(n.day)];
        return date(c, n.day);
    }

    /** 다음 수업 과목명(TTWWidget.Title: 16sp 굵게)이 폭 widthDp 한 줄에 드는지(끝 번호 붙이기에 쓴다) */
    private static Predicate<String> titleFits(Context c, int widthDp) {
        DisplayMetrics m = c.getResources().getDisplayMetrics();
        TextPaint p = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        p.setTextSize(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, 16, m));
        p.setTypeface(Typeface.DEFAULT_BOLD);
        float width = widthDp * m.density;
        return s -> p.measureText(s) <= width - 1;
    }

    // ------------------------------------------------------------ 오늘 수업

    /** 한 위젯에 넣을 수 있는 벌 수(RemoteViews 가 정한 것) */
    private static final int MOST_SIZES = 16;

    static RemoteViews today(Context c, WidgetData d, Calendar now, Bundle options, int theme) {
        WidgetData.Term t = d == null ? null : d.termOn(now);
        String problem = problem(c, d, t, R.string.w_untimed);
        List<WidgetData.Lesson> lessons = problem == null ? t.on(WidgetData.startOfDay(now)) : new ArrayList<>();
        if (lessons.isEmpty()) {
            RemoteViews v = todayHead(c, t, now, theme);
            v.setViewVisibility(R.id.w_rows, View.GONE);
            if (problem != null) {
                v.setOnClickPendingIntent(android.R.id.background, open(c, t, -1));
                empty(v, problem, "", d != null);
                return v;
            }
            WidgetData.Next n = WidgetData.next(t, now);
            v.setOnClickPendingIntent(android.R.id.background, open(c, t, n == null ? -1 : WidgetData.weekday(n.day)));
            // 남은 수업이 없으면 다른 위젯 셋과 같은 글(update208, QA 12/17: 종강 뒤에도 '오늘은 수업이 없어요'였다)
            int say = WidgetData.ymd(now) < t.start ? R.string.w_before_term : n == null ? R.string.w_term_over : R.string.w_no_class_today;
            empty(v, c.getString(say), n == null ? "" : c.getString(R.string.w_next_line, when(c, n), WidgetData.hm(n.lesson.start), n.lesson.name), false);
            return v;
        }
        // 행이 1개, 2개, … 인 벌마다 드는 높이를 잰다(update240). 안드로이드 12 이상은 그 벌들을 높이와 함께 다 넘겨서 런처가 위젯의 실제 높이에 드는 가장 큰 것을 고르고(크기를 바꿔도 그대로 맞는다),
        // 그 아래 판은 알려 준 높이에서 SLACK 을 빼고 여기서 고른다. 전에는 한 행을 39dp 로 세어(한글 줄은 47) 마지막 행의 강의실이 아래로 잘렸다(QA 12/24)
        int n = lessons.size(), most = Math.min(n, MOST_SIZES), min = WidgetData.minuteOfDay(now);
        RowText[] text = new RowText[n];
        float[] rows = new float[n], needs = new float[most];
        for (int i = 0; i < n; i++) {
            text[i] = new RowText(c, lessons.get(i), min);
            rows[i] = text[i].height(c);
        }
        Measure me = new Measure(c);
        float base = band(c, null, todayTitle(c, now), 12) + me.dp(px(c, 6) + px(c, 12) - px(c, 3)); // 머리 띠, 띠 아래 6, 아래 여백 12. 맨 아래 행은 아래 여백 3 을 빼고 그린다(row 의 last)
        float more = me.dp(px(c, 4)) + lineDp(c, c.getString(R.string.w_more, n), 13, false, true);
        int[][] picks = new int[most][];
        for (int i = 0; i < most; i++) {
            picks[i] = WidgetData.rowsToShow(lessons, min, i + 1);
            needs[i] = WidgetData.rowsNeed(rows, picks[i], base, more);
        }
        int[] wh = size(c, options, 250, 110);
        if (Build.VERSION.SDK_INT < 31) return todayRows(c, d, t, now, theme, text, picks[WidgetData.tallest(needs, wh[1] - SLACK)], me, wh[0]);
        Map<SizeF, RemoteViews> by = new LinkedHashMap<>();
        // 런처는 높이를 올림하고 1 을 더한 것보다 작으면 든다고 본다(RemoteViews.fitsIn): 2 를 더해 적으면 고른 벌이 자리를 넘지 않는다. 폭으로는 가르지 않는다
        for (int i = 0; i < most; i++) by.put(new SizeF(1, needs[i] + 2), todayRows(c, d, t, now, theme, text, picks[i], me, wh[0]));
        return Api31.bySize(by);
    }

    /** 머리 띠의 글: 오늘 10월 26일 (월) */
    private static String todayTitle(Context c, Calendar now) {
        return c.getString(R.string.w_today, date(c, now));
    }

    /** 오늘 수업의 바탕: 머리 띠와, 몸의 처음 모양 */
    private static RemoteViews todayHead(Context c, WidgetData.Term t, Calendar now, int theme) {
        RemoteViews v = new RemoteViews(c.getPackageName(), LAYOUTS[WidgetUpdater.TODAY][theme]);
        reset(v, TODAY_SHOWN, TODAY_HIDDEN);
        String day = todayTitle(c, now);
        v.setTextViewText(R.id.w_date, day);
        band(c, v, day, 12);
        v.setTextViewText(R.id.w_title, t != null ? t.title : "");
        return v;
    }

    /** 행 [pick[0], pick[1]) 를 둔 한 벌 */
    private static RemoteViews todayRows(Context c, WidgetData d, WidgetData.Term t, Calendar now, int theme, RowText[] text, int[] pick, Measure me, int widthDp) {
        RemoteViews v = todayHead(c, t, now, theme);
        v.setOnClickPendingIntent(android.R.id.background, open(c, t, WidgetData.weekday(now)));
        v.removeAllViews(R.id.w_rows);
        for (int i = pick[0]; i < pick[1]; i++) v.addView(R.id.w_rows, row(c, d, t, text[i], theme, me, widthDp, i == pick[1] - 1));
        int more = text.length - pick[1];
        if (more > 0) {
            v.setViewVisibility(R.id.w_sub, View.VISIBLE);
            v.setTextViewText(R.id.w_sub, c.getString(R.string.w_more, more));
        }
        return v;
    }

    /**
     * 강의실이 든 한 줄(다음 수업, 오늘 수업의 행. update239): 폭에 넘치면 주간 격자의 칸처럼 글자를 줄이고, 그래도 넘치면 건물만 쓴다(WidgetData.cellPlace, timePlace).
     * 동선 지도의 출처 글도 이리로 쓴다(source). 런처가 전에 줄인 크기 위에 다시 얹을 수 있어 크기를 늘 적는다. 스크린리더가 읽는 글은 그 둘레(수업 줄, 행)에 강의실까지 다 있다
     */
    private static void write(RemoteViews v, int id, float sp, WidgetData.CellPlace p) {
        v.setTextViewText(id, p.text);
        v.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_SP, sp * p.scale);
    }

    /** 오늘 수업 행 하나의 글. 높이를 재는 것과 그리는 것이 같은 글을 쓴다 */
    private static final class RowText {
        final WidgetData.Lesson lesson;
        final boolean past;
        final boolean current;
        final String time;
        final String late;
        final String more; // 강의실 뒤의 글(WidgetData.rowMore): '10:18 출발'(그날 첫 수업), '걷기 12분'
        final String said; // 스크린리더가 읽는 행(update243): 자리가 모자라 줄이거나 뺀 것까지

        RowText(Context c, WidgetData.Lesson l, int min) {
            lesson = l;
            past = l.end <= min;
            current = l.start <= min && min < l.end;
            time = WidgetData.hm(l.start) + "~" + WidgetData.hm(l.end);
            late = l.late > 0 && !past ? c.getString(R.string.w_late, l.late) : "";
            String leave = l.fromHome && l.walk >= 0 ? c.getString(R.string.w_hero_leave, WidgetData.hm(Math.max(0, l.leave()))) : "";
            String walk = l.walk >= 0 ? c.getString(R.string.w_walk, l.walk) : "";
            more = WidgetData.rowMore(l.place, leave, walk);
            said = WidgetData.said(l.name, late, l.place, leave, walk, time, current ? c.getString(R.string.w_now_tag) : "");
        }

        /** 행의 높이(dp, widget_today_row): 위아래 3, 과목명(14)과 아래 줄(12)과 그 사이 3. 오른쪽 칸(시각, 그 아래 '지금')이 더 높으면 그쪽 */
        float height(Context c) {
            float gap = px(c, 3) / c.getResources().getDisplayMetrics().density, tag = 2 * px(c, 1) / c.getResources().getDisplayMetrics().density;
            float sub = late.isEmpty() ? 0 : lineDp(c, late, 12, true, false);
            for (String x : new String[] { lesson.place, more }) if (!x.isEmpty()) sub = Math.max(sub, lineDp(c, x, 12, false, false));
            float left = lineDp(c, lesson.name, 14, !past, false) + gap + sub;
            float right = lineDp(c, time, 12, false, false) + (current ? gap + tag + lineDp(c, c.getString(R.string.w_now_tag), 12, true, false) : 0);
            return 2 * gap + Math.max(left, right);
        }
    }

    /** 행 하나. widthDp = 런처가 알려 준 위젯 폭, last = 맨 아래 행(바로 아래가 '외 n개' 나 위젯의 아래 여백이라 제 아래 여백은 뺀다) */
    private static RemoteViews row(Context c, WidgetData d, WidgetData.Term t, RowText x, int theme, Measure me, int widthDp, boolean last) {
        WidgetData.Lesson l = x.lesson;
        RemoteViews r = new RemoteViews(c.getPackageName(), x.past ? PAST_ROWS[theme] : ROWS[theme]);
        r.setOnClickPendingIntent(R.id.r_root, openItem(c, t, l)); // 행을 누르면 그 수업의 항목 시트(update77). 행 밖은 그 요일 동선 지도
        r.setContentDescription(R.id.r_root, x.said);
        if (last) r.setViewPadding(R.id.r_root, 0, px(c, 3), 0, 0);
        r.setInt(R.id.r_mark, "setBackgroundResource", mark(d, l, theme));
        r.setTextViewText(R.id.r_name, l.name);
        r.setTextViewText(R.id.r_time, x.time);
        if (!x.late.isEmpty()) {
            r.setViewVisibility(R.id.r_late, View.VISIBLE);
            r.setTextViewText(R.id.r_late, x.late);
        }
        if (x.current) r.setViewVisibility(R.id.r_now, View.VISIBLE);
        // 아래 줄: 지각, 강의실, 그 뒤의 글(안 드는 덩이는 저절로 빠진다: WidgetData.rowMore). 강의실이 안 들면 줄이거나 건물만 쓰고, 뒤의 글은 그러고 남은 자리에 드는 만큼 보인다.
        // 들 폭 = 위젯 폭 − 몸 좌우 24 − 막대 4와 사이 8 − 오른쪽 칸(사이 8 + 시각, 지금 수업이면 '지금' 태그와 넓은 쪽) − 지각 글과 사이 8. 1: 잰 폭과 그린 폭의 작은 차이
        if (l.place.isEmpty()) {
            r.setViewVisibility(R.id.r_sub, View.GONE);
        } else {
            float right = me.width(x.time, 12, false);
            if (x.current) right = Math.max(right, me.width(c.getString(R.string.w_now_tag), 12, true) + me.px(10));
            float room = me.px(widthDp - SLACK - 24 - 12 - 8 - 1) - right - (x.late.isEmpty() ? 0 : me.width(x.late, 12, true) + me.px(8));
            write(r, R.id.r_sub, 12, WidgetData.cellPlace(l.place, me.fits(12, room)));
        }
        if (!x.more.isEmpty()) {
            r.setViewVisibility(R.id.r_more, View.VISIBLE);
            r.setTextViewText(R.id.r_more, x.more);
        }
        return r;
    }

    // ------------------------------------------------------------ 주간 시간표

    /** 몸에서 격자 아래에 두는 여백(dp, layout/widget_week.xml 의 w_week_body 와 같다) */
    private static final int WEEK_FOOT = 10;

    static RemoteViews week(Context c, WidgetData d, Calendar now, Bundle options, int theme) {
        RemoteViews v = new RemoteViews(c.getPackageName(), LAYOUTS[WidgetUpdater.WEEK][theme]);
        reset(v, WEEK_SHOWN, WEEK_HIDDEN);
        WidgetData.Term t = d == null ? null : d.termOn(now);
        v.setOnClickPendingIntent(android.R.id.background, open(c, t, -1)); // 한 주 전체라 내 시간표로
        String title = t != null ? t.label : c.getString(R.string.widget_week_name);
        v.setTextViewText(R.id.w_title, title);
        v.setTextViewText(R.id.w_name, t != null ? t.title : "");
        float bandH = band(c, v, title, 10);
        // 시간이 정해지지 않은 강의뿐이면 빈 격자와 그 줄을 보인다(update277). 옛 자료(앱을 업데이트하고 아직 안 열었다)에는 그 수만 있어 보일 이름이 없다: 앱을 열면 새 자료가 온다
        String problem = t != null && !t.untimedItems.isEmpty() ? null : problem(c, d, t, R.string.w_no_data);
        int[] wh = size(c, options, 250, 250);
        float gridW = Math.max(60, wh[0] - 20), room = Math.max(60, wh[1] - bandH - 6 - WEEK_FOOT); // 몸 좌우 10씩, 머리 띠와 그 아래 6, 아래 10
        WidgetData.WeekRows rows = problem != null ? null : new WidgetData.WeekRows(t, room, WEEK_FOOT, WidgetData.weekFont(c.getResources().getConfiguration().fontScale));
        // 줄이 있으면 그림과 누르는 자리가 위젯의 아래 끝까지 간다(아래 여백은 그림 안에 있다)
        v.setViewPadding(R.id.w_week_body, px(c, 10), px(c, 6), px(c, 10), rows != null && rows.shown > 0 ? 0 : px(c, WEEK_FOOT));
        if (problem != null) {
            v.setViewVisibility(R.id.w_grid, View.GONE);
            empty(v, problem, "", d != null && (t == null || t.untimed == 0)); // '앱을 열면 …'은 문장이 할 일을 말한다
            return v;
        }
        String[] days = c.getResources().getStringArray(R.array.w_days_short);
        String said = c.getString(R.string.w_week_said, t.label + " " + t.title, WeekBitmap.describe(c, t, days));
        if (theme == WidgetData.DEVICE) { // 기기 설정: 두 장(layout(-night) 이 한 장을 보인다)
            v.setImageViewBitmap(R.id.w_grid_light, WeekBitmap.draw(c, d, t, now, gridW, rows, WidgetData.LIGHT, days));
            v.setImageViewBitmap(R.id.w_grid_dark, WeekBitmap.draw(c, d, t, now, gridW, rows, WidgetData.DARK, days));
            v.setContentDescription(R.id.w_grid_dark, said);
        } else { // 고른 한 벌: 그 레이아웃(widget_week_light 등)은 w_grid_light 만 보인다
            v.setImageViewBitmap(R.id.w_grid_light, WeekBitmap.draw(c, d, t, now, gridW, rows, theme, days));
        }
        v.setContentDescription(R.id.w_grid_light, said);
        // 수업 칸과 아래의 줄을 누르면 그 항목 시트(update77, update277): 그 자리에 투명한 누르는 칸을 그림과 같은 셈(WidgetData.WeekGrid, WeekRows)으로 놓는다.
        // 자리를 dp 로 정하는 것은 안드로이드 12 부터라 그 아래는 격자 전체가 내 시간표다
        v.removeAllViews(R.id.w_hits);
        if (Build.VERSION.SDK_INT >= 31) Api31.hits(c, v, t, gridW, rows, days);
        return v;
    }

    /** 안드로이드 12 이상에만 있는 것(그 아래 기기는 이 클래스를 읽지 않는다) */
    private static final class Api31 {
        /** 크기마다 다른 벌을 담은 위젯: 런처가 실제 크기에 드는 것 가운데 가장 큰 벌을 그린다 */
        static RemoteViews bySize(Map<SizeF, RemoteViews> by) {
            return new RemoteViews(by);
        }

        /** 주간 격자의 수업 칸과 그 아래의 줄마다 누르는 칸을 놓는다. 이름은 '월 09:30 생명과학 1 26동 104호', 줄은 '시간 미정 사회봉사 1'(다 못 보인 마지막 줄은 뒤에 ', 외 2개') */
        static void hits(Context c, RemoteViews v, WidgetData.Term t, float widthDp, WidgetData.WeekRows rows, String[] dayNames) {
            WidgetData.WeekGrid g = new WidgetData.WeekGrid(t, rows.hours, widthDp, rows.grid, 1, WidgetData.weekFont(c.getResources().getConfiguration().fontScale));
            for (int d = 0; d < g.days; d++) {
                List<WidgetData.Lesson> list = t.days.get(d);
                int[] lane = new int[list.size()], lanes = new int[list.size()];
                WidgetData.laneOf(list, lane, lanes);
                for (int i = 0; i < list.size(); i++) {
                    WidgetData.Lesson l = list.get(i);
                    hit(c, v, t, l, g.box(d, l, lane[i], lanes[i]), dayNames[d] + " " + WidgetData.hm(l.start) + " " + l.name + (l.place.isEmpty() ? "" : " " + l.place));
                }
            }
            for (int i = 0; i < rows.shown; i++) {
                WidgetData.Lesson l = t.untimedItems.get(i);
                float[] y = rows.hit(i);
                String more = rows.more > 0 && i == rows.shown - 1 ? c.getString(R.string.w_more, rows.more) : "";
                hit(c, v, t, l, new float[] { 0, y[0], widthDp, y[1] }, WidgetData.said(c.getString(R.string.w_untimed_said, l.name), more));
            }
        }

        /** 누르는 칸 하나(widget_week_hit)를 자리 b {왼쪽, 위, 오른쪽, 아래}(dp)로 w_hits 에 놓는다 */
        private static void hit(Context c, RemoteViews v, WidgetData.Term t, WidgetData.Lesson l, float[] b, String said) {
            if (!WidgetData.safeKey(l.key)) return; // 옛 자료(열쇠 없음): 칸 밖처럼 내 시간표
            RemoteViews hit = new RemoteViews(c.getPackageName(), R.layout.widget_week_hit);
            hit.setViewLayoutWidth(R.id.w_hit, Math.max(1, b[2] - b[0]), TypedValue.COMPLEX_UNIT_DIP);
            hit.setViewLayoutHeight(R.id.w_hit, Math.max(1, b[3] - b[1]), TypedValue.COMPLEX_UNIT_DIP);
            hit.setViewLayoutMargin(R.id.w_hit, RemoteViews.MARGIN_LEFT, b[0], TypedValue.COMPLEX_UNIT_DIP);
            hit.setViewLayoutMargin(R.id.w_hit, RemoteViews.MARGIN_TOP, b[1], TypedValue.COMPLEX_UNIT_DIP);
            hit.setContentDescription(R.id.w_hit, said);
            hit.setOnClickPendingIntent(R.id.w_hit, openItem(c, t, l));
            v.addView(R.id.w_hits, hit);
        }
    }

    /** 안드로이드 13 이상에만 있는 것(그 아래 기기는 이 클래스를 읽지 않는다) */
    private static final class Api33 {
        /** 한 줄 글의 높이(화소): 위젯 TextView 처럼(pad = 글자 위아래 여백), 대체 글꼴(한글)의 줄 높이까지 */
        static float lineHeight(String text, TextPaint p, boolean pad) {
            int width = Math.max(1, (int) Math.ceil(p.measureText(text)) + 1);
            return StaticLayout.Builder.obtain(text, 0, text.length(), p, width).setIncludePad(pad).setUseLineSpacingFromFallbacks(true)
                .setMaxLines(1).build().getHeight();
        }
    }

    // ------------------------------------------------------------ 동선 지도

    static RemoteViews map(Context c, WidgetData d, Calendar now, Bundle options, int theme) {
        RemoteViews v = new RemoteViews(c.getPackageName(), LAYOUTS[WidgetUpdater.MAP][theme]);
        reset(v, MAP_SHOWN, MAP_HIDDEN);
        WidgetData.Term t = d == null ? null : d.termOn(now);
        String problem = problem(c, d, t, R.string.w_no_route);
        // 보일 날: 오늘 수업이 남았으면(지금 수업 중 포함) 오늘, 다 끝났으면 다음 수업 날(다음 수업 위젯과 같다)
        WidgetData.Next n = problem == null ? WidgetData.next(t, now) : null;
        v.setOnClickPendingIntent(android.R.id.background, open(c, t, n == null ? -1 : WidgetData.weekday(n.day)));
        if (n == null) {
            String label = t != null ? t.label : c.getString(R.string.widget_map_name);
            v.setTextViewText(R.id.w_title, label);
            band(c, v, label, 10);
            v.setViewVisibility(R.id.w_map, View.GONE);
            v.setViewVisibility(R.id.w_sum, View.GONE);
            v.setImageViewResource(R.id.w_empty_icon, ROUTE_ICONS[theme]);
            empty(v, problem != null ? problem : c.getString(R.string.w_term_over), "", problem != null && d != null);
            return v;
        }
        List<WidgetData.Lesson> day = t.on(n.day);
        int[] wh = size(c, options, 250, 110);
        int walk = WidgetData.dayWalk(day);
        String sum = walk >= 0 ? c.getString(R.string.w_walk, walk) : "";
        if (sum.isEmpty()) v.setViewVisibility(R.id.w_sum, View.GONE);
        else v.setTextViewText(R.id.w_sum, sum);
        float sumW = sum.isEmpty() ? 0 : px(c, 8) + new Measure(c).width(sum, 12, false);
        String title = mapTitle(c, t, n, now, px(c, wh[0] - 20 - 1) - sumW); // 띠 좌우 10
        v.setTextViewText(R.id.w_title, title);
        float bandH = band(c, v, title, 10);
        RouteMap m = DayMapBitmap.data(c);
        if (!DayMapBitmap.drawable(m, day, d.home)) { // 강의실이 정해진 수업도 출발 자리도 지도에 없다
            v.setViewVisibility(R.id.w_map, View.GONE);
            v.setImageViewResource(R.id.w_empty_icon, ROUTE_ICONS[theme]);
            empty(v, c.getString(R.string.w_no_route), "", false);
            return v;
        }
        float mapW = wh[0] - 20, mapH = wh[1] - bandH - 6 - 10; // 몸 좌우 10씩, 머리 띠와 그 아래 6, 아래 10
        float[] source = source(c, v, mapW);
        if (theme == WidgetData.DEVICE) { // 기기 설정: 두 장(layout(-night) 이 한 장을 보인다)
            v.setImageViewBitmap(R.id.w_map_light, DayMapBitmap.draw(c, m, day, d.home, mapW, mapH, source, DayMapBitmap.LIGHT));
            v.setImageViewBitmap(R.id.w_map_dark, DayMapBitmap.draw(c, m, day, d.home, mapW, mapH, source, DayMapBitmap.DARK));
        } else { // 고른 한 벌: 그 레이아웃(widget_map_light 등)은 w_map_light 만 보인다
            v.setImageViewBitmap(R.id.w_map_light, DayMapBitmap.draw(c, m, day, d.home, mapW, mapH, source, DayMapBitmap.ink(theme)));
        }
        // 스크린리더: '오늘 10월 30일 (금) 동선 지도. 1 생명과학 1 26동 104호, 2 …'
        StringBuilder said = new StringBuilder();
        for (int i = 0; i < day.size(); i++) {
            WidgetData.Lesson l = day.get(i);
            said.append(i == 0 ? "" : ", ").append(i + 1).append(' ').append(l.name);
            if (!l.place.isEmpty()) said.append(' ').append(l.place);
        }
        String text = c.getString(R.string.w_map_said, title, said.toString());
        v.setContentDescription(R.id.w_map_light, text);
        if (theme == WidgetData.DEVICE) v.setContentDescription(R.id.w_map_dark, text);
        return v;
    }

    /**
     * 지도 오른쪽 아래의 출처 글(TTWWidget.MapAttr: 12sp, 좌우 6, 위아래 1)을 지도 폭 mapW(dp)에 맞춰 쓰고(WidgetData.mapSource), 그 글이 지도를 덮는 크기 { 폭, 높이 }(dp)를
     * 돌려준다. 런처가 전에 맞춘 글 위에 다시 얹을 수 있어 늘 적는다(write)
     */
    private static float[] source(Context c, RemoteViews v, float mapW) {
        Measure me = new Measure(c);
        float least = Math.min(1, 12 / me.dp(me.paint(12, false).getTextSize())); // 이 배율이면 12dp(글자 크기 1 의 크기)
        WidgetData.CellPlace p = WidgetData.mapSource(c.getString(R.string.w_map_attr), least, me.fits(12, me.px(mapW - SLACK - 12 - 1)));
        write(v, R.id.w_attr, 12, p);
        float wide = 0, high = 0;
        for (String line : p.text.split("\n")) {
            wide = Math.max(wide, widthDp(c, line, 12 * p.scale));
            high += lineDp(c, line, 12 * p.scale, false, false);
        }
        return new float[] { wide + 12, high + 2 };
    }

    /**
     * 동선 지도의 머리(room 은 그 자리의 폭, 화소): 오늘 10월 30일 (금), 내일 10월 31일 (토), 그 뒤면 날짜만 11월 2일 (월)(디자인 214판).
     * 개강 전에는 첫 수업 날 9월 1일 (화): 오른쪽 '걷기 31분'이 그날의 합이라 '첫 수업' 옆에 두면 첫 수업까지 31분으로 읽힌다(라이팅 12/17)
     */
    private static String mapTitle(Context c, WidgetData.Term t, WidgetData.Next n, Calendar now, float room) {
        if (n.kind != WidgetData.Next.LATER) return c.getString(R.string.w_today, date(c, now));
        if (WidgetData.ymd(now) < t.start) return firstClass(c, R.string.w_map_start, n.day, room);
        return n.daysAhead == 1 ? c.getString(R.string.w_on, when(c, n), date(c, n.day)) : date(c, n.day);
    }

    // ------------------------------------------------------------ 함께 쓰는 것

    /**
     * 빈 상태(widget_empty, update70): 머리 줄 아래 가운데에 아이콘, 지금 상태 한 문장(msg), 있으면 그 아래 한 줄(sub: 오늘 수업이 없는 날의 다음 수업)이나
     * '내 시간표 열기'(action: 대표 시간표가 없거나 비었을 때. 위젯 전체가 앱을 연다). 자료가 아직 없을 때('앱을 열면 …')는 문장이 할 일을 말해서 action 이 없다
     */
    private static void empty(RemoteViews v, String msg, String sub, boolean action) {
        v.setViewVisibility(R.id.w_empty, View.VISIBLE);
        v.setTextViewText(R.id.w_msg, msg);
        if (!sub.isEmpty()) {
            v.setViewVisibility(R.id.w_msg_sub, View.VISIBLE);
            v.setTextViewText(R.id.w_msg_sub, sub);
        } else if (action) {
            v.setViewVisibility(R.id.w_action, View.VISIBLE);
        }
    }

    /**
     * 보일 것이 없을 때의 글(없으면 null): 자료가 없다 · 이번 학기 대표 시간표가 없다 · 대표 시간표에 수업이 없다.
     * untimed = 시간이 정해지지 않은 강의만 있을 때의 글: 위젯마다 다르다(update277, 사용자 12/27 "수업 있긴한데": 전에는 그때도 수업이 없다고 했다)
     */
    private static String problem(Context c, WidgetData d, WidgetData.Term t, int untimed) {
        if (d == null) return c.getString(R.string.w_no_data);
        if (t == null) return c.getString(R.string.w_no_term);
        if (!t.timed()) return c.getString(t.untimed > 0 ? untimed : R.string.w_empty);
        return null;
    }

    /** 항목 표시 색(그 한 벌의 그림): 칸 색 설정이 교과구분이면 교과구분, 크리스마스 과목별이면 트리 자리(157판), 아니면 항목 색 */
    static int mark(WidgetData d, WidgetData.Lesson l, int theme) {
        if ("cls".equals(d.colors)) return CLS_MARKS[theme][WeekBitmap.clsIndex(l.cls)];
        if (theme == WidgetData.XMAS && l.tree >= 0) return TREE_MARKS[l.tree];
        return ITEM_MARKS[theme][Math.floorMod(l.color, ITEM_MARKS[theme].length)];
    }

    /** 10월 30일 (금) */
    static String date(Context c, Calendar day) {
        String[] short_ = c.getResources().getStringArray(R.array.w_days_short);
        return c.getString(R.string.w_date, day.get(Calendar.MONTH) + 1, day.get(Calendar.DAY_OF_MONTH), short_[WidgetData.weekday(day)]);
    }

    /** 10월 30일 */
    private static String monthDay(Context c, Calendar day) {
        return c.getString(R.string.w_month_day, day.get(Calendar.MONTH) + 1, day.get(Calendar.DAY_OF_MONTH));
    }

    /** 누르면 여는 앱 화면: 그 학기(t)와, day(월 0 … 일 6)가 있으면 그 요일의 동선 지도. -1 이면 내 시간표 */
    private static PendingIntent open(Context c, WidgetData.Term t, int day) {
        return intent(c, WidgetData.openUrl(OPEN_URL, t == null ? null : t.sem, day));
    }

    /** 수업 하나를 누르면 여는 앱 화면: 그 학기 대표 시간표(t.id)의 그 항목 시트(update77). 열쇠를 모르면(옛 자료) 내 시간표 */
    static PendingIntent openItem(Context c, WidgetData.Term t, WidgetData.Lesson l) {
        return intent(c, WidgetData.itemUrl(OPEN_URL, t == null ? null : t.sem, t == null ? "" : t.id, l.key));
    }

    /** 주소를 앱(AppActivity)에 넘기는 PendingIntent. 주소(data)가 다르면 다른 PendingIntent 다(같은 requestCode 여도) */
    private static PendingIntent intent(Context c, String url) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url), c, AppActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, 0, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
}
