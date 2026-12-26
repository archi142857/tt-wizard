import Foundation

/// 위젯의 글 — 백엔드 update207. 안드로이드의 values/strings.xml 과 WidgetViews.java 의 글을 그대로 쓴다(tests/test_ios.py 가 견준다).
/// 글을 고치면 두 판을 같이 고친다. 화면 코드를 쓰지 않는다.
enum WidgetText {

    static let days = ["월요일", "화요일", "수요일", "목요일", "금요일", "토요일", "일요일"]
    static let shortDays = ["월", "화", "수", "목", "금", "토", "일"]

    static let noData = "앱을 열면 대표 시간표가 보여요"
    static let noTerm = "이번 학기 대표 시간표가 없어요"
    static let empty = "대표 시간표에 수업이 없어요"
    static let untimed = "시간이 정해진 수업이 없어요"
    static let over = "이번 학기 수업이 끝났어요"
    static let noRoute = "강의실이 정해진 수업이 없어요"
    static let noMap = "앱을 열면 지도가 보여요" // 아이폰에만: 그날의 그림을 아직 그리지 않았다
    static let open = "내 시간표 열기"
    static let nowTag = "지금"
    static let mapSource = "© 국토지리정보원\u{2002} © OpenStreetMap"
    /// 한 줄에서 조각을 띄우는 자리: 글자 12 에서 8쯤(디자인 214판. 위젯에는 가운뎃점을 쓰지 않는다, update220)
    static let gap = "\u{2002} "

    /// 보일 것이 없을 때의 글(없으면 nil): 자료가 없다, 이번 학기 대표 시간표가 없다, 대표 시간표에 수업이 없다.
    /// loose 는 시간이 정해지지 않은 강의만 있을 때의 글이다: 동선 지도는 noRoute, 주간 시간표는 weekProblem(update277. 전에는 그때도 수업이 없다고 했다)
    static func problem(_ d: WidgetData?, _ t: WidgetData.Term?, loose: String = WidgetText.untimed) -> String? {
        if d == nil { return noData }
        guard let t = t else { return noTerm }
        if t.timed { return nil }
        return t.untimed > 0 ? loose : empty
    }

    /// 주간 시간표: 시간이 정해지지 않은 강의뿐이면 빈 격자와 그 줄을 보인다.
    /// 옛 자료(앱을 업데이트하고 아직 안 열었다)에는 그 수만 있어 보일 이름이 없다: 앱을 열면 새 자료가 온다
    static func weekProblem(_ d: WidgetData?, _ t: WidgetData.Term?) -> String? {
        if let t = t, !t.untimedItems.isEmpty { return nil }
        return problem(d, t, loose: noData)
    }

    // MARK: 날

    /// 10월 30일 (금)
    static func date(_ day: Moment) -> String {
        return "\(day.month)월 \(day.day)일 (\(shortDays[day.weekday]))"
    }

    /// 오늘 10월 30일 (금)
    static func today(_ now: Moment) -> String {
        return "오늘 \(date(now))"
    }

    /// 10월 30일
    private static func monthDay(_ day: Moment) -> String {
        return "\(day.month)월 \(day.day)일"
    }

    /// 다음 수업 날: 내일, 월요일(일주일 안), 11월 9일 (월)
    static func when(_ n: WidgetData.Next) -> String {
        if n.daysAhead == 1 { return "내일" }
        return n.daysAhead < 7 ? days[n.day.weekday] : date(n.day)
    }

    /// 다음 수업 위젯의 머리: 다음 수업, 지금 수업, 내일, 월요일, 11월 9일 (월).
    /// 개강 전에는 그 시간표의 첫 수업 날을 긴 것부터 늘어놓는다. 폭에 드는 첫째를 쓴다: … 로 잘린 날짜는 다른 날로 읽힌다
    static func captions(_ t: WidgetData.Term, _ n: WidgetData.Next, _ now: Moment) -> [String] {
        switch n.kind {
        case .today: return ["다음 수업"]
        case .now: return ["지금 수업"]
        case .later:
            if now.ymd >= t.start { return [when(n)] }
            return ["첫 수업 \(date(n.day))", "첫 수업 \(monthDay(n.day))", monthDay(n.day)]
        }
    }

    /// 동선 지도의 머리(captions 와 같이 긴 것부터): 오늘 10월 30일 (금), 내일 10월 31일 (토), 그 뒤면 날짜만.
    /// 개강 전에는 '첫 수업 날'이다: 오른쪽의 걷기는 그날의 합이라 '첫 수업' 옆에 두면 첫 수업까지 걷는 시간으로 읽힌다
    static func mapTitles(_ t: WidgetData.Term, _ n: WidgetData.Next, _ now: Moment) -> [String] {
        if n.kind != .later { return [today(now)] }
        if now.ymd < t.start { return ["첫 수업 날 \(date(n.day))", "첫 수업 날 \(monthDay(n.day))", monthDay(n.day)] }
        return [n.daysAhead == 1 ? "\(when(n)) \(date(n.day))" : date(n.day)]
    }

    // MARK: 수업

    /// 10:30~11:45
    static func range(_ l: WidgetData.Lesson) -> String {
        return "\(WidgetData.hm(l.start))~\(WidgetData.hm(l.end))"
    }

    static func walk(_ minutes: Int) -> String {
        return "걷기 \(minutes)분"
    }

    /// 5분 지각(늦지 않으면 "")
    static func late(_ minutes: Int) -> String {
        return minutes > 0 ? "\(minutes)분 지각" : ""
    }

    /// 다음 수업의 블록: 큰 줄(수는 크게, 앞뒤 낱말은 작게)과 그 아래 줄
    struct Hero: Equatable {
        var before = ""
        var number: String
        var after = ""
        var small = ""
        var late = ""
    }

    static func hero(_ h: WidgetData.Hero) -> Hero {
        switch h.kind {
        case .leave: return Hero(number: WidgetData.hm(h.minute), after: " 출발", small: walk(h.walk))
        case .walk: return Hero(before: "걷기 ", number: "\(h.walk)", after: "분", small: h.from.isEmpty ? "" : "\(h.from)에서", late: late(h.late))
        case .end: return Hero(number: WidgetData.hm(h.minute), after: " 끝", small: "오늘 마지막 수업")
        case .start: return Hero(number: WidgetData.hm(h.minute), after: " 시작")
        }
    }

    /// 오늘 수업의 행에서 강의실 뒤에 쓸 조각들: '10:18 출발'(그날 첫 수업), '걷기 12분'
    private static func chunks(_ l: WidgetData.Lesson) -> [String] {
        if l.walk < 0 { return [] }
        return (l.fromHome ? ["\(WidgetData.hm(max(0, l.leave))) 출발"] : []) + [walk(l.walk)]
    }

    /// 한 줄에 놓아 보는 글: 강의실(과 시각이나 걷기)과 글자 배율
    struct Place: Equatable {
        let text: String
        let scale: Double
    }

    /// 글자를 0.85배까지 줄여 본다
    private static func shrunk(_ text: String) -> [Place] {
        return [1, 0.95, 0.9, 0.85].map { Place(text: text, scale: $0) }
    }

    /// 한 줄에 놓아 볼 강의실들, 앞의 것부터(update239, 안드로이드의 WidgetData.cellPlace). 폭에 드는 첫째를 쓴다: 넘치면 0.85배까지 줄이고, 그래도 넘치면 '2동, 3동' 처럼 건물만.
    /// 호가 … 로 잘리면 다른 호로 읽힌다. 건물도 안 들면 맨 끝의 것이고, 끝이 줄어든다
    static func places(_ place: String) -> [Place] {
        return shrunk(place) + shrunk(WidgetData.buildings(place)) + [Place(text: place, scale: 1)]
    }

    /// 오늘 수업의 행 아래 줄에 놓아 볼 것들: 강의실은 places 의 차례고, 그 뒤 남은 자리에 드는 조각까지 붙인다(update245, 안드로이드와 같게. 전에는 강의실을 줄이면 뒤에 아무것도 없었다).
    /// 자리가 모자라면 '걷기 n분', '10:18 출발' 차례로 뺀다. 조금 줄인 강의실(0.95~0.85배) 뒤에는 조각이 들 자리가 없다
    static func rowLines(_ l: WidgetData.Lesson) -> [Place] {
        let rest = chunks(l)
        return places(l.place).flatMap { p -> [Place] in
            if p.scale < 1 { return [p] }
            return (0...rest.count).reversed().map { n in
                Place(text: ([p.text] + rest.prefix(n)).filter { !$0.isEmpty }.joined(separator: gap), scale: 1)
            }
        }
    }

    /// 다음 수업의 시각과 강의실을 한 줄로 쓸 때 놓아 볼 것들(update245, 디자인 244판. 안드로이드의 WidgetData.timePlace): 폭에 드는 첫째를 쓴다.
    /// '11:00~11:50 25동 101-1호' → '11:00 25동 101-1호' → '25동 101-1호' → '11:00~11:50 25동' → '11:00 25동' → '25동'. 끝 시각이 없는 것은 0.85배까지 줄여서라도 둔다:
    /// 블록이 '걷기 8분' 이면 시각을 말하는 줄이 여기뿐이다. 시각과 강의실 가운데 하나만 들면 강의실이다(어디로 가는지는 다른 줄에 없다)
    static func timePlaces(_ l: WidgetData.Lesson) -> [Place] {
        let steps: [Place] = [l.place, WidgetData.buildings(l.place)].flatMap { text -> [Place] in
            [Place(text: "\(range(l)) \(text)", scale: 1)] + shrunk("\(WidgetData.hm(l.start)) \(text)") + shrunk(text)
        }
        return steps + [Place(text: l.place, scale: 1)]
    }

    /// 오늘 수업이 없을 때의 글과 그 아래 줄. 남은 수업이 없으면(종강 뒤) 다른 위젯과 같은 글
    static func noClass(_ t: WidgetData.Term, _ now: Moment) -> String {
        if now.ymd < t.start { return "아직 개강 전이에요" }
        return WidgetData.next(t, now) == nil ? over : "오늘은 수업이 없어요"
    }

    static func nextLine(_ n: WidgetData.Next?) -> String {
        guard let n = n else { return "" }
        return "다음 수업 \(when(n)) \(WidgetData.hm(n.lesson.start)) \(n.lesson.name)"
    }

    static func more(_ count: Int) -> String {
        return "외 \(count)개"
    }

    // MARK: 주간 시간표의 칸

    /// 칸의 글을 줄로 나눈다: 줄에 드는 낱말은 통째로 두고, 줄보다 긴 낱말만 글자 사이에서 나눈다(디자인 규칙 '좁은 격자').
    /// 다 안 들어가면 마지막 줄 끝에 …. 그러면 두 글자도 안 남는 좁은 칸에는 … 없이 들어가는 데까지만 두고, 낱말은 중간에서 끊지 않는다('학 II' 가 '학 I' 로 읽히지 않게)
    static func rows(_ text: String, _ count: Int, _ fits: (String) -> Bool) -> [String] {
        var words = text.split(separator: " ").map { String($0) }
        var out: [String] = []
        while !words.isEmpty {
            let rest = words.joined(separator: " ")
            if fits(rest) { return out + [rest] }
            let last = out.count + 1 >= count
            if last {
                let short = head(rest, { fits($0 + "…") }).trimmingCharacters(in: .whitespaces)
                if short.count > 1 { return out + [short + "…"] }
            }
            var row = ""
            while let word = words.first, fits(row.isEmpty ? word : "\(row) \(word)") {
                row = row.isEmpty ? word : "\(row) \(word)"
                words.removeFirst()
            }
            if row.isEmpty {
                row = head(words[0], fits)
                words[0].removeFirst(row.count)
                if words[0].isEmpty { words.removeFirst() }
            }
            out.append(row)
            if last { return out }
        }
        return out
    }

    /// 한 줄에 드는 앞 글자들(적어도 한 글자)
    private static func head(_ text: String, _ fits: (String) -> Bool) -> String {
        var out = ""
        for letter in text {
            if !out.isEmpty && !fits(out + String(letter)) { break }
            out.append(letter)
        }
        return out
    }

    // MARK: 화면 읽기(VoiceOver)

    /// 조각을 쉼표로 잇는다(VoiceOver 는 띄운 자리에서 쉬지 않는다). 자리가 모자라 줄이거나 뺀 것까지 다 넣는다(update243, 안드로이드의 WidgetData.said)
    static func said(_ parts: [String]) -> String {
        return parts.filter { !$0.isEmpty }.joined(separator: ", ")
    }

    /// 다음 수업의 몸: '생명과학 1, 10:30~11:45, 26동 104호, 10:18 출발, 걷기 12분'
    static func saidNext(_ l: WidgetData.Lesson, _ h: Hero) -> String {
        let big = "\(h.before)\(h.number)\(h.after)"
        return said([l.name, range(l), l.place, big, h.small, h.late])
    }

    /// 오늘 수업의 행: '대학 글쓰기 1, 5분 지각, 1동 303호, 걷기 8분, 13:00~14:15, 지금'
    static func saidRow(_ l: WidgetData.Lesson, late: String, current: Bool) -> String {
        let last: [String] = [range(l), current ? nowTag : ""]
        return said([l.name, late, l.place] + chunks(l) + last)
    }

    /// '09:30 생명과학 1 26동 104호'
    static func said(_ l: WidgetData.Lesson) -> String {
        return "\(WidgetData.hm(l.start)) \(l.name)" + (l.place.isEmpty ? "" : " \(l.place)")
    }

    /// 주간 시간표의 격자 아래 줄: '시간 미정 사회봉사 1'(앱과 같다). 다 못 보인 마지막 줄은 '시간 미정 피아노실기, 외 2개'
    static func saidUntimed(_ name: String, rest: Int) -> String {
        return said(["시간 미정 \(name)", rest > 0 ? more(rest) : ""])
    }

    /// '오늘 10월 30일 (금) 동선 지도. 1 생명과학 1 26동 104호, 2 …'
    static func saidMap(_ title: String, _ day: [WidgetData.Lesson]) -> String {
        let list = day.enumerated().map { i, l in "\(i + 1) \(l.name)" + (l.place.isEmpty ? "" : " \(l.place)") }
        return "\(title) 동선 지도. \(list.joined(separator: ", "))"
    }

    // MARK: 누르면 여는 주소

    static func url(_ text: String) -> URL {
        return URL(string: text) ?? URL(string: "https://archi142857.github.io/tt-wizard/")!
    }
}
