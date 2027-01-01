import CoreGraphics
import Foundation

/// 홈 화면 위젯이 읽는 자료와 '지금 무엇을 보일지' — 백엔드 update207.
/// 안드로이드 WidgetData.java 를 그대로 옮겼다(이름과 차례도 같다). 자료는 app/src/native.js 가 기기 저장소의 대표 시간표로 만들어 TTWWidget.update 로 넘긴
/// 같은 JSON 이고, 칸의 뜻은 WidgetData.java 머리와 docs/timetables.md '홈 화면 위젯'에 있다.
/// 두 판이 같은 답을 내는지는 tests/widget_java 의 WidgetGolden 이 만든 답(Tests/Fixtures/golden.json)으로 Tests/GoldenTests.swift 가 견준다.
/// 한쪽의 셈을 고치면 다른 쪽도 고친다. 앱과 위젯이 같이 쓰고(Shared), 화면 코드를 쓰지 않는다.
struct WidgetData {

    static let maxCharacters = 256 * 1024 // 이보다 긴 자료는 읽지 않는다

    /// 크리스마스 트리 자리 이름(timetables.js TREE_SLOTS 와 같은 차례): 별(맨 위), 잎 1~6, 줄기(맨 아래)
    static let tree = ["star", "leaf-1", "leaf-2", "leaf-3", "leaf-4", "leaf-5", "leaf-6", "trunk"]

    // MARK: 자료

    /// 수업 하나(그날 시작 차례). 시각은 자정부터 분
    struct Lesson: Equatable {
        var name = ""
        var place = "" // "301동 118호", 강의실 미정이면 ""
        var cls = "etc" // "req" | "elec" | "gen" | "etc"
        var start = 0
        var end = 0
        var color = 0 // 0~7
        var tree = -1 // 크리스마스 트리 자리(tree 의 차례). 옛 자료면 -1(색 번호로 칠한다)
        var walk = -1 // 앞 자리에서 걷는 분, 모르면 -1
        var fromHome = true // 그날 첫 위치 확정 수업(출발 지점에서 걷는다)
        var late = 0 // 앞 수업에서 오면 늦는 분
        var b = "" // 건물 id("301"), 강의실 미정이면 ""
        var back = -1 // 그날 마지막 위치 확정 수업이면 출발·도착 지점으로 돌아가는 분, 아니면 -1
        var key = "" // 항목 열쇠(timetables.js itemKey). 모르면 ""
        var index = 0 // 그날 몇째 수업인지(0부터)

        /// 출발 지점에서 이 수업에 가려면 나서야 하는 시각(분). 모르면 -1
        var leave: Int { fromHome && walk >= 0 ? start - walk : -1 }
    }

    /// 대표 시간표가 있는 학기 하나
    struct Term {
        var sem = ""
        var id = "" // 대표 시간표 id(모르면 "")
        var label = "" // "2026년 2학기"
        var title = "" // 대표 시간표 이름
        var from = 0
        var to = 0 // 위젯이 이 학기를 보이는 날들(yyyymmdd)
        var start = 0
        var end = 0 // 수업하는 날들: 학사 일정의 개강일~종강일, 그 자료가 없는 학기는 from~to
        var skip: Set<Int> = [] // 그 사이의 수업 없는 날(공휴일)
        var days: [[Lesson]] = Array(repeating: [], count: 7) // 월(0)~일(6)
        var untimed = 0 // 시간이 정해지지 않은 강의의 수
        var untimedItems: [Lesson] = [] // 그 강의들(넣은 차례. 이름, 열쇠, 색만 있다). 옛 자료면 수가 있어도 비어 있다(update277)

        var timed: Bool { days.contains { !$0.isEmpty } }

        /// 그날(달력)의 수업. 개강 전, 종강 뒤, 수업 없는 날이면 빈 목록
        func on(_ date: Moment) -> [Lesson] {
            let day = date.ymd
            return day < start || day > end || skip.contains(day) ? [] : days[date.weekday]
        }
    }

    var colors = "item" // "item" | "cls"
    var home = "" // 출발·도착 지점 id(모르면 "")
    var scheme = "system" // 앱 테마 탭에서 고른 것: "system"(기본 = 기기 설정) | "light" | "dark"
    var themeOff = "" // 그 해에 끈 이벤트 테마('xmas-2026'). 없으면 ""
    var terms: [Term] = []

    /// 자료 JSON → WidgetData. 비었거나 깨졌으면 nil(위젯은 '앱을 열면 대표 시간표가 보여요')
    static func parse(_ json: String?) -> WidgetData? {
        guard let json = json, !json.isEmpty, json.utf16.count <= maxCharacters,
              let root = (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [String: Any],
              int(root["v"], 0) >= 1 else { return nil }
        var out = WidgetData()
        out.colors = text(root["colors"]) == "cls" ? "cls" : "item"
        out.home = text(root["home"])
        let scheme = text(root["scheme"])
        out.scheme = scheme == "light" || scheme == "dark" ? scheme : "system"
        out.themeOff = text(root["themeOff"])
        out.terms = (root["terms"] as? [Any] ?? []).compactMap { term($0 as? [String: Any]) }
        return out
    }

    private static func term(_ o: [String: Any]?) -> Term? {
        guard let o = o, let rawDays = o["days"] as? [Any] else { return nil }
        let from = parseDay(text(o["from"])), to = parseDay(text(o["to"]))
        guard from >= 0, to >= from else { return nil }
        var out = Term()
        out.sem = text(o["sem"])
        out.id = text(o["id"])
        out.label = text(o["label"])
        out.title = text(o["title"])
        out.from = from
        out.to = to
        let first = parseDay(text(o["start"])), last = parseDay(text(o["end"])) // 개강일, 종강일
        if first < 0 || last < first { // 학사 일정이 없는 학기
            out.start = from
            out.end = to
        } else {
            out.start = first
            out.end = last
            out.skip = Set((o["skip"] as? [Any] ?? []).map { parseDay(text($0)) })
        }
        out.untimed = max(0, int(o["untimed"], 0))
        out.untimedItems = (o["untimedItems"] as? [Any] ?? []).compactMap { ($0 as? [String: Any]).map { item($0) } }
        for d in 0..<7 {
            let raw = d < rawDays.count ? rawDays[d] as? [Any] ?? [] : []
            let list = raw.compactMap { lesson($0 as? [String: Any]) }
            // 시작, 끝 차례. 같으면 자료의 차례 그대로(자바의 정렬과 같게)
            let order = list.indices.sorted { a, b in
                if list[a].start != list[b].start { return list[a].start < list[b].start }
                if list[a].end != list[b].end { return list[a].end < list[b].end }
                return a < b
            }
            out.days[d] = order.enumerated().map { n, i in
                var l = list[i]
                l.index = n
                return l
            }
        }
        return out
    }

    private static func lesson(_ x: [String: Any]?) -> Lesson? {
        guard let x = x else { return nil }
        let start = int(x["start"], -1), end = int(x["end"], -1)
        guard start >= 0, end > start, end <= 24 * 60 else { return nil }
        var l = item(x)
        l.place = text(x["place"])
        l.start = start
        l.end = end
        l.walk = int(x["walk"], -1)
        l.fromHome = text(x["from"]) != "class"
        l.late = max(0, int(x["late"], 0))
        l.b = text(x["b"])
        l.back = int(x["back"], -1)
        return l
    }

    /// 항목의 이름과 열쇠와 색: 시간이 있는 수업과 시간이 정해지지 않은 강의가 같다
    private static func item(_ x: [String: Any]) -> Lesson {
        var l = Lesson()
        l.name = text(x["name"])
        l.cls = x["cls"] == nil ? "etc" : text(x["cls"])
        l.color = mod(int(x["color"], 0), 8)
        l.key = text(x["k"])
        l.tree = tree.firstIndex(of: text(x["tree"])) ?? -1
        return l
    }

    private static func text(_ value: Any?) -> String {
        return value as? String ?? ""
    }

    private static func int(_ value: Any?, _ other: Int) -> Int {
        return (value as? NSNumber)?.intValue ?? other
    }

    static func mod(_ a: Int, _ n: Int) -> Int {
        return ((a % n) + n) % n
    }

    /// "2026-09-01" → 20260901, 아니면 -1
    static func parseDay(_ s: String) -> Int {
        let c = Array(s.utf8)
        guard c.count == 10, c[4] == 45, c[7] == 45 else { return -1 }
        var n = 0
        for (i, x) in c.enumerated() where i != 4 && i != 7 {
            guard x >= 48, x <= 57 else { return -1 }
            n = n * 10 + Int(x - 48)
        }
        return n
    }

    /// 오늘 보일 학기: 수업하는 날들에 오늘이 든 학기, 없으면 가장 먼저 개강하는 앞으로의 학기. 없으면 nil.
    /// 종강 뒤에도 from~to 안이면(보강 기간) 다음 학기에 수업이 든 대표 시간표가 있을 때만 그 학기로 넘어간다(없으면 주간 시간표에서 이번 학기를 계속 본다)
    func termOn(_ now: Moment) -> Term? {
        let day = now.ymd
        var shown: Term?, next: Term?
        for t in terms {
            if t.start <= day && day <= t.end { return t }
            if t.start > day {
                if next == nil || t.start < next!.start { next = t }
            } else if shown == nil && day <= t.to {
                shown = t
            }
        }
        return shown == nil || next?.timed == true ? next : shown
    }

    // MARK: 테마

    /// 위젯이 그리는 한 벌: 기기 설정을 따르는 라이트·다크, 고른 라이트, 고른 다크, 크리스마스
    enum Theme: Int {
        case device = 0, light, dark, xmas
    }

    /// 이벤트 테마 (이름, 시작 MM-DD, 끝 MM-DD(그날까지, 기기 날짜)): web/js/app.js 의 THEMES, WidgetData.java 의 THEMES 와 같은 기간이다(tests/test_ios.py 가 견준다)
    static let themes = [(name: "xmas", from: "12-01", to: "12-31")]

    /// 지금 그릴 한 벌(앱 화면과 같은 판단): 기간 안의 이벤트 테마(그 해에 끄지 않았으면) → 고른 라이트·다크 → 기본(기기 설정)
    func theme(_ now: Moment) -> Theme {
        let md = String(format: "%02d-%02d", now.month, now.day)
        for t in WidgetData.themes where md >= t.from && md <= t.to && themeOff != "\(t.name)-\(now.year)" { return .xmas }
        return scheme == "light" ? .light : scheme == "dark" ? .dark : .device
    }

    // MARK: 다음 수업

    struct Next {
        enum Kind: Int {
            case today = 0 // 오늘 남은 수업(지금 수업 중이면 그다음)
            case now // 지금 수업이 오늘 마지막
            case later // 오늘은 끝: 다음 수업 날의 첫 수업
        }

        var kind: Kind
        var lesson: Lesson
        var current: Lesson? // 지금 수업 중이면 그 수업
        var day: Moment // 그 수업의 날(0시)
        var daysAhead: Int
    }

    /// 지금 시각에 보일 다음 수업. 학기에 수업이 없거나 학기가 끝나는 날까지 없으면 nil
    static func next(_ t: Term, _ now: Moment) -> Next? {
        let today = now.startOfDay, min = now.minute
        var current: Lesson?
        for l in t.on(today) {
            if l.start > min { return Next(kind: .today, lesson: l, current: current, day: today, daysAhead: 0) }
            if l.end > min { current = l }
        }
        if let current = current { return Next(kind: .now, lesson: current, current: current, day: today, daysAhead: 0) }
        for ahead in 1...400 {
            let d = today.adding(days: ahead)
            if d.ymd > t.end { return nil }
            if let first = t.on(d).first { return Next(kind: .later, lesson: first, current: nil, day: d, daysAhead: ahead) }
        }
        return nil
    }

    /// 다음에 위젯을 다시 그릴 때: 오늘 남은 수업의 시작·끝, 다음 날 0시 가운데 가장 이른 것
    func nextChange(_ now: Moment) -> Date {
        let today = now.startOfDay, tomorrow = now.next(clock: 1440).date, min = now.minute
        guard let t = termOn(now), let m = t.on(today).flatMap({ [$0.start, $0.end] }).filter({ $0 > min }).min() else { return tomorrow }
        return Swift.min(tomorrow, now.next(clock: m).date)
    }

    // MARK: 주간 시간표의 지금 줄

    /// 지금 줄을 옮겨 그리는 간격(분)
    static let nowStep = 5

    /// 주간 격자 오늘 열에 지금 줄을 그릴 분(자정부터). 오늘이 그 학기 안의 보이는 요일이고 그 격자에 보이는 시각 h 안일 때만, 아니면 -1.
    /// 시간이 정해진 수업이 하나도 없으면 견줄 수업이 없어 긋지 않는다(디자인 12/27)
    static func nowLine(_ t: Term?, _ now: Moment, _ h: (Int, Int)) -> Int {
        guard let t = t, t.timed else { return -1 }
        let day = now.ymd, min = now.minute
        if day < t.from || day > t.to || now.weekday >= dayCount(t) { return -1 }
        return h.0 * 60 <= min && min < h.1 * 60 ? min : -1
    }

    /// 지금 줄을 그릴 시각: 그린 줄은 다음 칸(nowStep 의 배수)에 다시 그릴 때까지 남으므로 지금과 다음 칸 사이의 가운데
    static func nowLineTime(_ now: Moment) -> Moment {
        let sec = now.minute * 60 + now.second
        let next = (now.minute / nowStep + 1) * nowStep * 60
        return now.adding(seconds: (next - sec) / 2)
    }

    /// 지금 줄을 다시 그릴 때: 보이기 전이면 보이기 시작할 때, 보이는 동안 다음 칸(끝 시각에 지운다). 오늘 더 그릴 줄이 없으면 nil.
    /// 안드로이드처럼 빈 시간을 빼지 않은 시각(hours)으로 본다
    func nextNowLine(_ now: Moment) -> Date? {
        guard let t = termOn(now), t.timed else { return nil }
        let day = now.ymd, days = WidgetData.dayCount(t)
        if day < t.from || day > t.to || now.weekday >= days { return nil }
        let h = WidgetData.hours(t, days), min = now.minute, lo = h.0 * 60, hi = h.1 * 60
        if min >= hi { return nil }
        let step = WidgetData.nowStep
        return now.next(clock: min < lo ? lo : Swift.min((min / step + 1) * step, hi)).date
    }

    // MARK: 다음 수업의 큰 줄

    ///   leave  그날 첫 수업(출발 지점에서): 큰 줄 '14:44 출발', 아래 '걷기 16분'
    ///   walk   앞 수업에서: 큰 줄 '걷기 8분', 아래 '25동에서'와 늦으면 '5분 지각'
    ///   end    지금 수업이 오늘 마지막: 큰 줄 '16:50 끝', 아래 '오늘 마지막 수업'
    ///   start  걷는 시간을 모름: 큰 줄 '15:00 시작'
    struct Hero: Equatable {
        enum Kind: Int {
            case leave = 0, walk, end, start
        }

        var kind: Kind
        var minute = -1 // leave 나설 시각, end 끝 시각, start 시작 시각. walk 는 -1
        var walk = -1 // 걷는 분(모르면 -1)
        var from = "" // walk 의 앞 건물 '25동'(모르면 "")
        var late = 0
    }

    static func hero(_ t: Term, _ n: Next) -> Hero {
        let l = n.lesson
        if n.kind == .now { return Hero(kind: .end, minute: l.end) }
        if l.walk < 0 { return Hero(kind: .start, minute: l.start) }
        if l.fromHome { return Hero(kind: .leave, minute: max(0, l.leave), walk: l.walk) }
        let prev = placedBefore(t.on(n.day), l)
        return Hero(kind: .walk, walk: l.walk, from: prev.map { buildingPart($0.place) } ?? "", late: l.late)
    }

    /// 그날 l 앞의 강의실이 정해진 수업 가운데 마지막(걷기의 출발 자리). 건물 id 로 보고, 그날 건물 id 가 하나도 없는 옛 자료만 강의실 표기로 본다
    static func placedBefore(_ day: [Lesson], _ l: Lesson) -> Lesson? {
        let withB = day.contains { !$0.b.isEmpty }
        return day.prefix(while: { $0.index != l.index }).last { withB ? !$0.b.isEmpty : !$0.place.isEmpty }
    }

    /// '301동 118호' → '301동'
    static func buildingPart(_ place: String) -> String {
        let s = place.trimmingCharacters(in: .whitespacesAndNewlines)
        return s.firstIndex(of: " ").map { String(s[..<$0]) } ?? s
    }

    /// 강의실 표기에 나오는 건물 모두(update237): '301동 118호' → '301동', 반을 두 건물로 나눈 수업 '2동 104-1호, 3동 107호' → '2동, 3동'.
    /// 첫 건물만 쓰면 3동으로 갈 학생이 잘못 안다. 한 건물의 여러 강의실('61동 320, 102~107호')은 '61동'
    static func buildings(_ place: String) -> String {
        var out: [String] = []
        for part in place.trimmingCharacters(in: .whitespacesAndNewlines).components(separatedBy: ", ") {
            let named = part.range(of: "^[0-9]+(-[0-9]+)?동(?=[ (]|$)", options: .regularExpression).map { String(part[$0]) }
            guard let name = named ?? (out.isEmpty ? buildingPart(part) : nil), !out.contains(name) else { continue }
            out.append(name)
        }
        return out.joined(separator: ", ")
    }

    // MARK: 누르면 여는 주소

    /// 위젯을 누르면 여는 주소의 앞(화면이 '#tab=mine' 을 보고 내 시간표로 간다)
    static let openBase = "https://archi142857.github.io/tt-wizard/#tab=mine"

    /// 학기가 있으면 '&sem=2026-2', 요일이 있으면 '&route=4'(월 0 … 일 6): 그 요일의 동선 지도
    static func openUrl(_ sem: String?, _ day: Int) -> String {
        var url = openBase
        if let sem = sem, sem.range(of: "^[0-9]{4}-[12SW]$", options: .regularExpression) != nil { url += "&sem=\(sem)" }
        if day >= 0 && day < 7 { url += "&route=\(day)" }
        return url
    }

    /// 열쇠·id 로 쓸 수 있는 글(화면 navOf 와 같은 꼴)
    static func safeKey(_ s: String) -> Bool {
        return s.range(of: "^[A-Za-z0-9._-]{1,64}$", options: .regularExpression) != nil && !s.hasSuffix("\n")
    }

    /// 수업을 누르면 여는 주소: 그 시간표의 그 항목 시트. 열쇠를 모르면(옛 자료) 내 시간표
    static func itemUrl(_ sem: String?, _ id: String, _ key: String) -> String {
        let url = openUrl(sem, -1)
        guard safeKey(key) else { return url }
        return url + (safeKey(id) ? "&tt=\(id)" : "") + "&item=\(key)"
    }

    // MARK: 동선 지도

    /// 걷는 구간 하나: from → to(건물 id). num = 도착하는 수업의 그날 차례(1…), 돌아가는 길은 0
    struct Leg: Equatable {
        var from: String
        var to: String
        var num: Int
    }

    /// 그날 걷는 구간: 출발 지점 → 첫 위치 확정 수업 → … → 마지막 위치 확정 수업 → 출발 지점. 같은 건물 안에서는 걷지 않는다
    static func legs(_ day: [Lesson], _ home: String) -> [Leg] {
        var out: [Leg] = []
        var at = home
        for (i, l) in day.enumerated() where !l.b.isEmpty {
            if !at.isEmpty && at != l.b { out.append(Leg(from: at, to: l.b, num: i + 1)) }
            at = l.b
        }
        if !home.isEmpty && !at.isEmpty && at != home { out.append(Leg(from: at, to: home, num: 0)) }
        return out
    }

    /// 그날 걷는 분 합(가는 길 + 돌아가는 길). 하나라도 모르면 -1
    static func dayWalk(_ day: [Lesson]) -> Int {
        var sum = 0
        var known = false
        for l in day where !l.b.isEmpty {
            if l.walk < 0 { return -1 }
            sum += l.walk + max(0, l.back)
            known = true
        }
        return known ? sum : -1
    }

    /// 그날의 동선 지도 그림을 찾는 열쇠: 출발 지점과 건물 차례가 같으면 같은 그림이다(WidgetMaps 가 파일 이름에 쓴다)
    static func dayKey(_ day: [Lesson], _ home: String) -> String {
        return home + ">" + day.map { $0.b }.joined(separator: ",")
    }

    // MARK: 그리기에 쓰는 셈

    /// 보일 행 [첫, 끝): 아직 안 끝난 수업부터 fit 개(넘치면 '외 n개' 줄과 같이 들어가는 withMore 개), 남는 자리는 앞의 끝난 수업으로 채운다
    static func rowsToShow(_ lessons: [Lesson], _ min: Int, _ fit: Int, withMore: Int) -> Range<Int> {
        let n = lessons.count
        guard let first = lessons.firstIndex(where: { $0.end > min }) else { return max(0, n - fit)..<n }
        if n - first > fit { return first..<(first + max(1, Swift.min(withMore, fit))) }
        return max(0, n - fit)..<n
    }

    /// 보일 요일 수: 월~금, 토·일은 수업이 있을 때만
    static func dayCount(_ t: Term) -> Int {
        return !t.days[6].isEmpty ? 7 : !t.days[5].isEmpty ? 6 : 5
    }

    /// 수업이 있는 시각: 첫 수업이 시작하는 시(내림), 마지막 수업이 끝나는 시(올림), 가장 짧은 수업의 분. 시간이 정해진 수업이 없으면 nil
    static func taught(_ t: Term, _ days: Int) -> (from: Int, to: Int, least: Int)? {
        var lo = 24 * 60, hi = 0, least = 24 * 60
        for l in t.days.prefix(days).joined() {
            lo = Swift.min(lo, l.start)
            hi = Swift.max(hi, l.end)
            least = Swift.min(least, l.end - l.start)
        }
        if hi == 0 { return nil }
        return (from: lo / 60, to: (hi + 59) / 60, least: least)
    }

    /// 보일 시각 [시작 시, 끝 시): 앱의 내 시간표처럼 9~18시이고, 더 이르거나 늦은 수업이 있으면 정시까지 넓힌다(update296). 낮은 위젯에서는 여기서 빈 시간을 뺀다(shownHours)
    static func hours(_ t: Term, _ days: Int) -> (Int, Int) {
        guard let at = taught(t, days) else { return (9, 18) }
        return (Swift.min(9, at.from), Swift.max(18, at.to))
    }

    /// 높이 height 인 격자에 보일 시각(디자인 296판, 안드로이드와 같다): hours 에서 시작해, 가장 짧은 수업(75분보다 짧으면 75분)의 칸에 글이 세 줄(과목명 두 줄과 강의실)보다 적게 드는 동안
    /// 수업이 없는 끝을 한 시간씩 뺀다. 저녁을 먼저 빼고 그다음이 아침이다. 수업이 있는 시간은 빼지 않고, 네 시간보다 줄이지 않는다
    static func shownHours(_ t: Term, _ days: Int, height: Double, font: Double) -> (Int, Int) {
        var h = hours(t, days)
        guard let at = taught(t, days) else { return h }
        let long = Double(Swift.max(75, at.least)) / 60
        while h.1 - h.0 > 4 {
            let hour = (height - 16 * font) / Double(h.1 - h.0)
            if cellLines(long * hour - 1.5, font) >= 3 { break }
            if h.1 > at.to {
                h.1 -= 1
            } else if h.0 < at.from {
                h.0 += 1
            } else {
                break
            }
        }
        return h
    }

    /// 겹치는 수업은 나란히: (몇째 줄, 그 무리의 줄 수)
    static func lanes(_ list: [Lesson]) -> [(lane: Int, of: Int)] {
        var out = Array(repeating: (lane: 0, of: 1), count: list.count)
        var i = 0
        while i < list.count {
            var j = i, end = list[i].end
            var ends: [Int] = []
            while j < list.count && (j == i || list[j].start < end) { // 시작 차례라 겹치는 무리는 이어진다
                let l = list[j]
                let k = ends.firstIndex { $0 <= l.start } ?? ends.count
                if k == ends.count { ends.append(l.end) } else { ends[k] = l.end }
                out[j].lane = k
                end = max(end, l.end)
                j += 1
            }
            for x in i..<j { out[x].of = ends.count }
            i = j
        }
        return out
    }

    /// 주간 격자의 칸 자리(점). hours = 보일 시각(WeekRows.hours), font = 격자 글자 배율
    struct WeekGrid {
        let days: Int
        let hours: (Int, Int)
        let head: Double
        let gutter: Double
        let colW: Double
        let hourH: Double
        let gap = 1.5

        init(_ t: Term, hours: (Int, Int), width: Double, height: Double, font: Double) {
            days = WidgetData.dayCount(t)
            self.hours = hours
            head = 16 * font
            gutter = 16 * font
            colW = (width - gutter) / Double(days)
            hourH = (height - head) / Double(hours.1 - hours.0)
        }

        /// 그 분(자정부터)의 높이
        func y(_ minute: Int) -> Double {
            return head + (Double(minute) / 60 - Double(hours.0)) * hourH
        }

        /// 그 요일 수업 하나의 칸
        func box(_ day: Int, _ l: Lesson, _ at: (lane: Int, of: Int)) -> CGRect {
            let x0 = gutter + Double(day) * colW, laneW = colW / Double(at.of)
            let left = x0 + Double(at.lane) * laneW + gap, right = x0 + Double(at.lane + 1) * laneW - gap
            let top = y(l.start) + gap / 2, bottom = y(l.end) - gap / 2
            return CGRect(x: left, y: top, width: max(0, right - left), height: max(0, bottom - top))
        }
    }

    /// 격자 바로 아래에 시간이 정해지지 않은 강의를 한 줄씩 두는 자리(점, 격자의 위에서부터 잰다. update277, 안드로이드의 WidgetData.WeekRows 와 같고 까닭도 거기 있다).
    /// room = 줄이 없을 때의 격자 높이, foot = 그 아래 여백, font = 격자 글자 배율
    struct WeekRows {
        let shown: Int // 보이는 줄 수
        let more: Int // 못 보인 강의 수: 마지막 줄 끝의 '외 n개'
        let grid: Double // 격자 높이
        let row: Double // 줄 높이
        let full: Double // 줄이 있으면 위젯의 아래 끝까지(남은 여백도 마지막 줄을 누르는 자리다), 없으면 격자 높이
        let hours: (Int, Int) // 격자에 보일 시각

        init(_ t: Term, room: Double, foot: Double, font: Double) {
            let count = t.untimedItems.count, days = WidgetData.dayCount(t)
            var span = 9, hour = 12.0 // 줄 수를 정할 때의 시간 수와 한 시간의 하한: 수업이 없으면 9~18시
            if let at = WidgetData.taught(t, days) {
                span = Swift.max(4, at.to - at.from)
                hour = 24.5
            }
            let least = 16 * font + Double(span) * hour * font
            let line = 20 * font
            var k = count
            while k > 1 && room + 4 - Double(k) * line < least { k -= 1 }
            shown = k
            more = count - k
            row = line
            grid = k == 0 ? room : room + 4 - Double(k) * line
            full = k == 0 ? room : room + foot
            hours = WidgetData.shownHours(t, days, height: grid, font: font)
        }

        /// 줄 i 의 위
        func top(_ i: Int) -> Double {
            return grid + 2 + Double(i) * row
        }

        /// 줄 i 를 누르는 자리의 위와 아래: 격자의 아래 끝에서 위젯의 아래 끝까지를 줄끼리 나눈다
        func hit(_ i: Int) -> (Double, Double) {
            return (i == 0 ? grid : top(i), i == shown - 1 ? full : top(i + 1))
        }
    }

    /// 칸에 과목명 한 줄과 강의실 한 줄을 두는 높이(글자 배율 1): 9.5 와 8.5 의 줄(1.2배)과 그 사이 1.5
    private static let cellTwo = 9.5 * 1.2 + 1.5 + 8.5 * 1.2

    /// 주간 격자의 칸(높이 h, 글자 배율 f)에 드는 글의 줄 수(과목명과 강의실을 합쳐서). 한 줄도 안 들면 0.
    /// 두 줄이 위아래 여백 3 때문에만 안 들면 여백을 줄여(cellPad) 두 줄로 둔다(update277, 안드로이드와 같다)
    static func cellLines(_ h: Double, _ f: Double) -> Int {
        let room = h - 6
        let lines = room < 9.5 * f * 0.9 ? 0 : max(1, Int(room / (9.5 * f * 1.2)))
        return lines < 2 && h - 2 >= cellTwo * f ? 2 : lines
    }

    /// 그 칸 글의 위아래 여백: 3, 두 줄을 두려고 줄이면 1 까지
    static func cellPad(_ h: Double, _ f: Double) -> Double {
        return cellLines(h, f) == 2 ? min(3, max(1, (h - cellTwo * f) / 2)) : 3
    }

    /// 09:05
    static func hm(_ minutes: Int) -> String {
        return String(format: "%02d:%02d", minutes / 60, minutes % 60)
    }

    /// 과목명 끝의 짧은 번호(숫자 한두 자리, II 같은 로마 숫자, 영문 한 글자)를 앞 낱말과 줄을 바꾸지 않는 띄어쓰기(U+00A0)로 잇는다(app.js glueTail 과 같은 규칙).
    /// 앞 낱말과 번호가 한 줄에 안 들면 그대로 둬야 해서, 드는지를 fits 로 묻는다
    static func glueTail(_ text: String, _ fits: (String) -> Bool) -> String {
        guard let at = text.range(of: " ([0-9]{1,2}|[IVX]{1,4}|[\u{2160}-\u{216B}]|[A-Za-z])$", options: .regularExpression) else { return text }
        let head = text[..<at.lowerBound], tail = text[text.index(after: at.lowerBound)...]
        guard let last = head.last, !last.isWhitespace, let word = head.split(whereSeparator: { $0.isWhitespace }).last else { return text }
        return fits("\(word) \(tail)") ? "\(head)\u{00A0}\(tail)" : text
    }
}

/// 기기 시간대의 시각 하나(안드로이드 판의 Calendar 자리)
struct Moment {
    let date: Date
    let calendar: Calendar

    /// 기기의 시간대로 본 그레고리력(기기 달력이 불교력이나 일본력이어도 날짜가 같게)
    static var device: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone.current
        return c
    }

    init(_ date: Date, _ calendar: Calendar = Moment.device) {
        self.date = date
        self.calendar = calendar
    }

    var year: Int { calendar.component(.year, from: date) }
    var month: Int { calendar.component(.month, from: date) }
    var day: Int { calendar.component(.day, from: date) }
    var second: Int { calendar.component(.second, from: date) }
    var ymd: Int { year * 10000 + month * 100 + day }
    /// 월 = 0 … 일 = 6
    var weekday: Int { (calendar.component(.weekday, from: date) + 5) % 7 }
    /// 자정부터 분
    var minute: Int { calendar.component(.hour, from: date) * 60 + calendar.component(.minute, from: date) }
    var startOfDay: Moment { Moment(calendar.startOfDay(for: date), calendar) }

    func adding(days: Int) -> Moment {
        return Moment(calendar.date(byAdding: .day, value: days, to: date) ?? date.addingTimeInterval(Double(days) * 86400), calendar)
    }

    func adding(minutes: Int) -> Moment {
        return Moment(date.addingTimeInterval(Double(minutes) * 60), calendar)
    }

    func adding(seconds: Int) -> Moment {
        return Moment(date.addingTimeInterval(Double(seconds)), calendar)
    }

    /// 이 뒤에 시계가 자정부터 minute 분을 처음 가리키는 때(1440 은 다음 날이 시작하는 때). 0시에 분을 더해서 세면 서머타임이 바뀌는 날에 한 시간이 어긋난다
    func next(clock minute: Int) -> Moment {
        if minute >= 1440 { return startOfDay.adding(days: 1).startOfDay } // 0시에 시계를 돌려 1시에 시작하는 날이 있는 나라도 있다
        let at = calendar.nextDate(after: date, matching: DateComponents(hour: minute / 60, minute: minute % 60, second: 0), matchingPolicy: .nextTime)
        return Moment(at ?? date.addingTimeInterval(60), calendar)
    }
}
