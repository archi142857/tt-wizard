package com.ttwizard.app;

import java.io.IOException;
import java.net.URLEncoder;
import java.util.Calendar;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * 계정 알림 — 백엔드 세션(update219, 사용자 12/17 '알림까지도', 디자인 '폰 알림'의 '계정 알림', 글은 라이팅). 이용이 제한된 본인에게 앱을 켜지 않아도 알린다.
 *   이용 정지(닉네임까지 바뀌었어도): '친구 기능 일부가 정지됐어요' + '1월 7일 14:32까지예요. 사유는 앱에서 확인해 주세요.'
 *   임시 닉네임만: '닉네임이 임시 닉네임으로 바뀌었어요' + '앱에서 사유를 보고 새 닉네임을 정해 주세요'
 * 알림을 보내는 서버가 없어서 편람을 받아 보는 때에 본인의 제한 문서(Firestore restrictions/{uid}, docs/account.md '이용 제한')를 하루에 한 번 같이 읽는다(Notifier.checkLimit).
 * 제한마다 한 번만 알리고, 앱에서 이미 봤으면(seen) 알리지 않는다. 사유는 알리지 않으므로 서버에 달라고 하지도 않는다.
 * 로그인은 웹 화면(Firebase SDK) 안에만 있어서, 앱을 켤 때 account.js 가 로그인한 계정을 맡긴다(TTW_APP.limit.watch). 로그아웃했거나 계정을 지웠으면 맡긴 것을 지운다(법무 12/17).
 * 안드로이드 코드 없이 돈다(tests/widget_java 의 WidgetGolden). 아이폰 App/LimitNews.swift 와 같은 규칙이다.
 */
final class LimitNews {

    private LimitNews() {}

    /** 이때부터 묻는다: 2026년 12월 31일 0시(한국). 그 전의 처리방침에는 이 접속이 없다(법무 12/17). account.js 의 RESTRICT_FROM, firestore.rules 의 restrictOpen 과 같은 날 */
    static final long FROM = 1_798_642_800_000L;
    /** 하루에 한 번: 편람을 보는 때가 아침과 저녁 둘(BookNews.SLOTS)이라 스무 시간이 지났으면 묻는다 */
    static final long EVERY = 20 * 60 * 60_000L;
    /** 누르면 친구 탭(맨 위에 이용 제한 카드) */
    static final String OPEN_URL = "https://archi142857.github.io/tt-wizard/#tab=friends";

    private static final String TOKEN_URL = "https://securetoken.googleapis.com/v1/token?key=";
    private static final String STORE_URL = "https://firestore.googleapis.com/v1/projects/";
    private static final String TEMP_NICK = "임시 닉네임"; // account.js 의 TEMP_NICK
    private static final long DAY = 24 * 60 * 60_000L;

    /** 맡아 둔 계정과 지난 일. 글(JSON) 그대로 기기의 파일 하나에 둔다 */
    static final class Watch {
        final String uid;
        final String token; // Firebase 로그인을 이어 가는 토큰(refresh token)
        final String key; // 웹 설정의 apiKey
        final String project; // 웹 설정의 projectId
        final long seen; // 이때 걸린 제한까지는 알렸거나 앱에서 봤다(ms)
        final long last; // 마지막으로 물은 때. 없으면 0
        final long told; // 마지막으로 알린 때. 없으면 0

        private Watch(String uid, String token, String key, String project, long seen, long last, long told) {
            this.uid = uid;
            this.token = token;
            this.key = key;
            this.project = project;
            this.seen = seen;
            this.last = last;
            this.told = told;
        }

        /** 화면이 맡긴 계정. 같은 계정이면 지난 일(old)을 잇는다. 빠진 칸이 있으면 null */
        static Watch of(String uid, String token, String key, String project, Watch old) {
            if (uid == null || token == null || key == null || project == null || token.isEmpty() || key.isEmpty()
                || !uid.matches("[A-Za-z0-9]{1,128}") || !project.matches("[a-z0-9-]{1,64}")) return null;
            boolean same = old != null && old.uid.equals(uid);
            return new Watch(uid, token, key, project, same ? old.seen : 0, same ? old.last : 0, same ? old.told : 0);
        }

        static Watch parse(String json) {
            if (json == null) return null;
            try {
                JSONObject o = new JSONObject(json);
                Watch w = of(o.optString("uid", ""), o.optString("token", ""), o.optString("key", ""), o.optString("project", ""), null);
                return w == null ? null : w.with(w.token, o.optLong("seen", 0), o.optLong("last", 0), o.optLong("told", 0));
            } catch (JSONException | RuntimeException e) {
                return null;
            }
        }

        Watch with(String token, long seen, long last, long told) {
            return new Watch(uid, token, key, project, seen, last, told);
        }

        /** 앱이 at 에 걸린 제한을 보여 줬다 */
        Watch saw(long at) {
            return with(token, Math.max(seen, at), last, told);
        }

        String json() {
            try {
                return new JSONObject().put("uid", uid).put("token", token).put("key", key).put("project", project).put("seen", seen).put("last", last).put("told", told).toString();
            } catch (JSONException e) {
                throw new IllegalStateException(e);
            }
        }
    }

    /** 서버의 답 */
    static final class Reply {
        final int status;
        final String body;

        Reply(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    /** 서버에 묻는 일(Notifier.ask). bearer 는 로그인 증명, form 은 보낼 글이고 없으면 null 이다 */
    interface Web {
        Reply ask(String url, String bearer, String form) throws IOException;
    }

    static final class Note {
        final int id;
        final String title;
        final String text;

        Note(int id, String title, String text) {
            this.id = id;
            this.title = title;
            this.text = text;
        }
    }

    static final class Result {
        final Watch keep; // 새로 적어 둘 것. null 이면 그 로그인은 이제 안 되니 맡은 것을 지운다
        final Note note; // 알릴 것. 없으면 null

        Result(Watch keep, Note note) {
            this.keep = keep;
            this.note = note;
        }
    }

    /** 지금 물을 때인가(기기 시각이 뒤로 갔으면 바로) */
    static boolean due(Watch w, long now) {
        return w != null && now >= FROM && (now - w.last >= EVERY || now < w.last);
    }

    /** 본인의 제한을 묻고 알릴 것을 고른다. 서버에 안 닿았거나 모르는 답이면 null(맡은 것은 그대로 두고 다음에 편람을 볼 때 다시 묻는다) */
    static Result look(Watch w, Web web, long now) {
        try {
            Reply r = web.ask(TOKEN_URL + code(w.key), null, "grant_type=refresh_token&refresh_token=" + code(w.token));
            if (r.status == 400) return new Result(null, null); // 다른 데서 계정을 지웠거나 로그인이 끊겼다. 다시 로그인하면 앱이 새로 맡긴다
            if (r.status != 200) return null;
            JSONObject login = new JSONObject(r.body);
            String proof = login.optString("id_token", "");
            if (proof.isEmpty()) return null;
            String fresh = login.optString("refresh_token", ""); // 서버가 새것을 줄 때가 있다
            Watch next = w.with(fresh.isEmpty() ? w.token : fresh, w.seen, now, w.told);
            JSONObject d = read(w, web, proof, "restrictions", "rename", "from", "days");
            long from = time(value(d, "from", "timestampValue"));
            if (from <= w.seen) return new Result(next, null); // 제한이 없거나, 이미 알렸거나 앱에서 봤다
            String days = value(d, "days", "integerValue");
            long end = from + (days.matches("\\d{1,3}") ? Integer.parseInt(days) : 0) * DAY;
            int id = ("limit:" + from).hashCode();
            Note note = null;
            if (end > now) {
                note = new Note(id, "친구 기능 일부가 정지됐어요", when(end) + "까지예요. 사유는 앱에서 확인해 주세요.");
            } else if ("true".equals(value(d, "rename", "booleanValue")) && TEMP_NICK.equals(value(read(w, web, proof, "profiles", "nick"), "nick", "stringValue"))) { // 그사이 새로 정했으면 알릴 것이 없다
                note = new Note(id, "닉네임이 임시 닉네임으로 바뀌었어요", "앱에서 사유를 보고 새 닉네임을 정해 주세요");
            }
            return new Result(note == null ? next : next.with(next.token, from, now, now), note);
        } catch (IOException | JSONException | RuntimeException e) {
            return null;
        }
    }

    /** 본인의 문서 하나에서 names 칸만. 없거나 규칙이 막으면 null, 그 밖의 답은 예외 */
    private static JSONObject read(Watch w, Web web, String proof, String folder, String... names) throws IOException, JSONException {
        Reply r = web.ask(STORE_URL + w.project + "/databases/(default)/documents/" + folder + "/" + w.uid + "?mask.fieldPaths=" + String.join("&mask.fieldPaths=", names), proof, null);
        if (r.status == 404 || r.status == 403) return null;
        if (r.status != 200) throw new IOException("status " + r.status);
        return new JSONObject(r.body).optJSONObject("fields");
    }

    private static String value(JSONObject fields, String name, String kind) {
        JSONObject v = fields == null ? null : fields.optJSONObject(name);
        return v == null ? "" : v.optString(kind, "");
    }

    private static String code(String s) throws IOException {
        return URLEncoder.encode(s, "UTF-8");
    }

    private static final Pattern TIME = Pattern.compile("(\\d{4})-(\\d\\d)-(\\d\\d)T(\\d\\d):(\\d\\d):(\\d\\d)(?:\\.(\\d{1,9}))?Z");

    /** 서버의 시각 '2026-12-31T05:32:10.123456Z' → ms(아래는 버린다: account.js 도 그렇게 넘긴다). 모르는 꼴이면 0 */
    private static long time(String s) {
        Matcher m = TIME.matcher(s);
        if (!m.matches()) return 0;
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
        c.clear();
        c.set(Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)) - 1, Integer.parseInt(m.group(3)), Integer.parseInt(m.group(4)), Integer.parseInt(m.group(5)), Integer.parseInt(m.group(6)));
        return c.getTimeInMillis() + (m.group(7) == null ? 0 : Integer.parseInt((m.group(7) + "00").substring(0, 3)));
    }

    /** '1월 7일 14:32'(기기의 시간대. 앱의 이용 제한 카드와 같은 글) */
    private static String when(long ms) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(ms);
        return (c.get(Calendar.MONTH) + 1) + "월 " + c.get(Calendar.DAY_OF_MONTH) + "일 " + ClassAlerts.hm(WidgetData.minuteOfDay(c));
    }
}
