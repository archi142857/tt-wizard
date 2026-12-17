import Foundation

/// 위젯을 고르는 화면의 보기 — 백엔드 update207. 지어낸 시간표다(안드로이드 미리 보기 layout/widget_*_preview.xml 과 같은 금요일).
/// 놓은 위젯에는 쓰지 않는다. 앱을 아직 열지 않았거나 대표 시간표가 없을 때만 고르는 화면에 나온다.
enum WidgetSample {

    /// 2026년 10월 30일 (금) 10시
    static let now: Moment = {
        let calendar = Moment.device
        let parts = DateComponents(year: 2026, month: 10, day: 30, hour: 10)
        return Moment(calendar.date(from: parts) ?? Date(timeIntervalSince1970: 1_793_322_000), calendar)
    }()

    private static func lesson(_ name: String, _ place: String, _ start: String, _ end: String, _ color: Int, _ more: String) -> String {
        func minutes(_ s: String) -> Int {
            let x = s.split(separator: ":").compactMap { Int($0) }
            return x[0] * 60 + x[1]
        }
        return "{\"name\":\"\(name)\",\"place\":\"\(place)\",\"start\":\(minutes(start)),\"end\":\(minutes(end)),\"color\":\(color),\(more)}"
    }

    static let json: String = {
        let biology = lesson("생명과학 1", "26동 104호", "10:30", "11:45", 1, "\"b\":\"26\",\"walk\":12,\"from\":\"home\"")
        let writing = lesson("대학 글쓰기 1", "1동 303호", "13:00", "14:15", 0, "\"b\":\"1\",\"walk\":8,\"from\":\"class\",\"back\":11")
        let calculus = lesson("미적분학 1", "25동 210호", "09:30", "10:45", 2, "\"b\":\"25\",\"walk\":11,\"from\":\"home\"")
        let statistics = lesson("통계학", "28동 102호", "14:00", "15:15", 3, "\"b\":\"28\",\"walk\":4,\"from\":\"class\",\"back\":13")
        let english = lesson("대학영어 1", "2동 206호", "11:00", "12:15", 5, "\"b\":\"2\",\"walk\":10,\"from\":\"home\",\"back\":10")
        let days = [[calculus, statistics], [english], [biology, writing], [english], [biology, writing], [], []]
        let list = days.map { "[" + $0.joined(separator: ",") + "]" }.joined(separator: ",")
        return "{\"v\":1,\"colors\":\"item\",\"home\":\"gate\",\"terms\":[{\"sem\":\"2026-2\",\"label\":\"2026년 2학기\",\"title\":\"시간표 1\","
            + "\"from\":\"2026-09-01\",\"to\":\"2026-12-21\",\"days\":[\(list)]}]}"
    }()

    static let data: WidgetData? = WidgetData.parse(json)
}
