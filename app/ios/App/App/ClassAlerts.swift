import Foundation

/// 수업 알림 — 백엔드 update207. 안드로이드 ClassAlerts.java 와 같은 셈이다(출발 시각, 글, 누르면 여는 주소). 규칙은 그 파일 머리와 docs/app.md '폰 알림'.
/// 다른 것은 거는 방법뿐이다: 안드로이드는 다음 알림 하나에 알람을 걸고(시스템이 늦출 수 있어 미리 깬다, wake), 아이폰은 앞으로의 알림을 시각에 맞춰 미리 예약한다(upcoming).
/// 한 앱이 예약할 수 있는 것은 64개까지라 앞에서부터 채우고, 앱을 열거나 시스템이 깨울 때마다 다시 채운다(Notifier).
/// 화면 코드와 알림 코드를 쓰지 않는다. 두 판이 같은 답을 내는지는 Tests/GoldenTests.swift 가 본다.
enum ClassAlerts {

    /// 알림 시각: 출발할 때, 출발 5분·10분(처음)·15분·30분 전
    static let leads = [0, 5, 10, 15, 30]
    static let defaultLead = 10
    /// 예약해 둘 날 수와 개수. 64개 가운데 나머지는 편람 알림 몫으로 둔다
    static let horizonDays = 60
    static let maxPending = 56

    struct Alert: Equatable {
        var at: Date // 알릴 때
        var depart: Date // 출발 시각. 걷는 시간을 모르면 시작 시각
        var id: String // 같은 날·같은 수업이면 같다
        var title: String
        var text: String
        var url: String
    }

    /// 고른 값이 고를 수 있는 것이 아니면 처음 값
    static func lead(_ minutes: Int) -> Int {
        return leads.contains(minutes) ? minutes : defaultLead
    }

    /// 출발 시각(자정부터 분). 걷는 시간을 모르면 -1
    static func departOf(_ l: WidgetData.Lesson) -> Int {
        return l.walk < 0 ? -1 : max(0, l.start - l.walk + (l.fromHome ? 0 : l.late))
    }

    /// 알림 제목: '유전학, 10:18 출발'. 걷는 시간을 모르면 '유전학, 10:30 시작'. 과목명을 먼저 쓰고 시작 시각은 쓰지 않는다(update225, 사용자 12/19, 디자인 218판).
    /// 알림에는 가운뎃점을 쓰지 않는다(update220, 사용자 12/17)
    static func titleOf(_ l: WidgetData.Lesson) -> String {
        let depart = departOf(l)
        if depart < 0 { return "\(l.name), \(WidgetData.hm(l.start)) 시작" }
        return "\(l.name), \(WidgetData.hm(depart)) 출발"
    }

    /// 알림 글: '12분, 25동에서 83동 201호까지'. 그날 첫 수업이거나 앞 건물을 모르면 '12분, 83동 201호까지',
    /// 늦으면 '18분, 301동 105호까지, 3분 지각'(지각은 뒤에, 사용자 12/18), 강의실이 없으면 '12분 거리'. 걷는 시간을 모르면 강의실만.
    /// 걷는 분을 먼저 쓰고 '걷기'는 쓰지 않는다(update226, 사용자 12/19, 디자인 220판)
    static func textOf(_ day: [WidgetData.Lesson], _ l: WidgetData.Lesson) -> String {
        if l.walk < 0 { return l.place.isEmpty ? "강의실 미정" : l.place }
        let late = l.late > 0 && !l.fromHome
        let tail = late ? ", \(l.late)분 지각" : ""
        if l.place.isEmpty { return "\(l.walk)분 거리\(tail)" }
        let line = "\(l.walk)분, \(l.place)까지\(tail)"
        guard !l.fromHome, !late, let prev = WidgetData.placedBefore(day, l) else { return line }
        let from = WidgetData.buildingPart(prev.place)
        return from.isEmpty ? line : "\(l.walk)분, \(from)에서 \(l.place)까지"
    }

    /// 그날 알릴 것들. 날은 위젯과 같다(Term.on): 개강일~종강일이고 수업 없는 날이 아닌 날
    static func onDay(_ d: WidgetData, _ lead: Int, _ date: Moment) -> [Alert] {
        var out: [Alert] = []
        let ymd = date.ymd, midnight = date.startOfDay
        for t in d.terms {
            let day = t.on(date)
            for l in day where l.walk != 0 { // 0분이면 같은 건물이라 나설 일이 없다
                let depart = departOf(l)
                let minute = depart >= 0 ? depart : l.start
                let go = minute > 0 ? midnight.next(clock: minute) : midnight // 0시에 분을 더하면 서머타임이 바뀌는 날에 한 시간이 어긋난다
                out.append(Alert(
                    at: go.adding(minutes: -lead).date,
                    depart: go.date,
                    id: "class:\(t.sem):\(ymd):\(l.start):\(l.key):\(l.name)",
                    title: titleOf(l),
                    text: textOf(day, l),
                    url: WidgetData.itemUrl(t.sem, t.id, l.key)))
            }
        }
        return out.enumerated().sorted { a, b in a.element.at != b.element.at ? a.element.at < b.element.at : a.offset < b.offset }.map { $0.element }
    }

    /// 지금 뒤의 알림을 앞에서부터 limit 개까지(같은 id 는 한 번)
    static func upcoming(_ d: WidgetData, _ lead: Int, _ now: Moment, limit: Int = ClassAlerts.maxPending) -> [Alert] {
        var out: [Alert] = []
        var seen: Set<String> = []
        for i in 0...horizonDays {
            for a in onDay(d, lead, now.startOfDay.adding(days: i)) where a.at > now.date && seen.insert(a.id).inserted {
                out.append(a)
                if out.count >= limit { return out }
            }
        }
        return out
    }
}
