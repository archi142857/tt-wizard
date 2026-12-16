import Foundation

/// 위젯을 언제 다시 그릴지 — 백엔드 update207.
/// 안드로이드는 바뀔 때마다 알람을 걸어 다시 그린다(WidgetUpdater). 아이폰은 앞으로의 그림을 시각과 함께 미리 넘기고, 시스템이 그때마다 바꿔 보인다.
/// 다시 묻는 횟수에는 하루 한도(40~70번쯤)가 있어서 한 번에 여러 개를 넘긴다. 화면 코드를 쓰지 않는다(시험은 Tests/WidgetTests.swift).
enum WidgetTimeline {

    struct Plan: Equatable {
        var dates: [Date] // 그림이 바뀌는 때(첫째는 지금)
        var reload: Date? // 이때 다시 묻는다. 없으면 앱이 자료를 넘길 때까지 그대로다
    }

    /// 다음 수업·오늘 수업: 수업이 시작하거나 끝날 때와 날이 바뀔 때
    static func changes(_ d: WidgetData?, _ now: Moment, limit: Int = 30) -> Plan {
        return plan(d, now, limit) { data, at in data.nextChange(at) }
    }

    /// 주간 시간표: 그에 더해 오늘 열의 지금 줄을 옮길 때
    static func week(_ d: WidgetData?, _ now: Moment, limit: Int = 36) -> Plan {
        return plan(d, now, limit) { data, at in
            let change = data.nextChange(at)
            guard let line = data.nextNowLine(at) else { return change }
            return min(line, change)
        }
    }

    private static func plan(_ d: WidgetData?, _ now: Moment, _ limit: Int, _ next: (WidgetData, Moment) -> Date) -> Plan {
        guard let d = d else { return Plan(dates: [now.date], reload: nil) }
        var dates = [now.date]
        var at = now
        while true {
            let date = next(d, at)
            if dates.count >= limit { return Plan(dates: dates, reload: date) }
            dates.append(date)
            at = Moment(date, now.calendar)
        }
    }

    /// 동선 지도에 보이는 것: 이것이 같으면 같은 그림이라 새로 넘기지 않는다
    private struct Face: Equatable {
        var today: Int // 머리 글(오늘 · 내일 · 월요일)은 오늘과 보일 날로 정해진다
        var day: Int
        var later: Bool
        var picture: String
    }

    private static func face(_ d: WidgetData, _ now: Moment) -> Face {
        let theme = d.theme(now)
        guard let t = d.termOn(now), let n = WidgetData.next(t, now) else { return Face(today: 0, day: 0, later: false, picture: "") }
        return Face(today: now.ymd, day: n.day.ymd, later: n.kind == .later, picture: "\(theme.rawValue) \(WidgetData.dayKey(t.on(n.day), d.home))")
    }

    /// 동선 지도: 보일 날이나 머리 글이 바뀔 때만. 그림은 무거워서 한 번에 두 가지까지 넘긴다
    static func map(_ d: WidgetData?, _ now: Moment, limit: Int = 12) -> Plan {
        guard let d = d else { return Plan(dates: [now.date], reload: nil) }
        var last = face(d, now)
        var dates = [now.date]
        var pictures: Set<String> = [last.picture]
        var at = now
        for _ in 0..<400 {
            at = Moment(d.nextChange(at), now.calendar)
            let next = face(d, at)
            if next == last { continue }
            pictures.insert(next.picture)
            if pictures.count > 2 || dates.count >= limit { return Plan(dates: dates, reload: at.date) }
            dates.append(at.date)
            last = next
        }
        return Plan(dates: dates, reload: at.date)
    }
}
