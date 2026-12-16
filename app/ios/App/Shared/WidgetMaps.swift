import CoreGraphics
import Foundation

/// 동선 지도 위젯의 그림 가운데 무엇을 미리 그려 둘지 — 백엔드 update207.
/// 안드로이드는 위젯을 그릴 때 지도도 같이 그린다(DayMapBitmap.java). 아이폰의 위젯은 쓸 수 있는 메모리가 30 MB 쯤이라 지도 자료(basemap.json 등)를 열지 못한다.
/// 그래서 앱이 켜져 있을 때 앞으로 보일 그림을 앱 화면이 그려 두고(app/src/widget-map.js, 안드로이드와 같은 셈), 위젯은 파일을 보이기만 한다.
/// 화면 코드를 쓰지 않는다(시험은 Tests/WidgetTests.swift).
enum WidgetMaps {

    /// 동선 지도 위젯의 크기
    enum Family: String, CaseIterable {
        case medium, large
    }

    /// 그림의 색 한 벌(widget-map.js 의 INKS 이름)
    enum Ink: String, CaseIterable {
        case light, dark, xmas
    }

    static let horizonDays = 21 // 이만큼 앞까지 그려 둔다(앱을 세 주 넘게 열지 않으면 그림 대신 글이 나온다)
    static let unplacedDays = 2 // 아직 놓지 않은 크기는 다음 수업 날 둘만: 처음 놓았을 때 바로 보이게
    /// 그림 하나의 화소 수. 위젯 그림에는 넘으면 통째로 안 나오는 한도가 있다(기기마다 다르고, 알려진 낮은 값이 718,080)
    static let maxPixels = 400_000.0

    /// 위젯 안의 자리(점): 좌우와 아래 여백, 머리 띠, 띠와 지도 사이. WidgetViews.swift 의 MapView 와 같은 값을 쓴다
    static let side: CGFloat = 12
    static let band: CGFloat = 28
    static let gap: CGFloat = 6

    /// 그려 달라는 그림 하나(TTWWidget.maps 가 앱 화면에 넘긴다)
    struct Job: Equatable {
        var id: String
        var home: String // 출발 지점 id
        var stops: [String] // 그날 수업의 건물 id 차례대로(강의실 미정이면 "")
        var w: Double
        var h: Double // 점
        var scale: Double // 1점이 몇 화소인지
        var ink: Ink
    }

    // MARK: 크기

    private struct Row {
        let screen: (Int, Int)
        let medium: (Int, Int)
        let large: (Int, Int)
    }

    /// 화면 크기마다의 위젯 크기(점): 애플 '위젯' 안내의 표. 폭이 좁은 것부터
    private static let rows: [Row] = [
        Row(screen: (320, 568), medium: (292, 141), large: (292, 311)),
        Row(screen: (360, 780), medium: (329, 155), large: (329, 345)),
        Row(screen: (375, 667), medium: (321, 148), large: (321, 324)),
        Row(screen: (375, 812), medium: (329, 155), large: (329, 345)),
        Row(screen: (390, 844), medium: (338, 158), large: (338, 354)),
        Row(screen: (393, 852), medium: (338, 158), large: (338, 354)),
        Row(screen: (414, 736), medium: (348, 157), large: (348, 357)),
        Row(screen: (414, 896), medium: (360, 169), large: (360, 379)),
        Row(screen: (428, 926), medium: (364, 170), large: (364, 382)),
        Row(screen: (430, 932), medium: (364, 170), large: (364, 382))
    ]

    /// 그 화면의 위젯 크기. 표에 없는 새 화면은 더 넓지 않은 것 가운데 가장 넓은 줄을 쓴다(그림은 자리를 채우게 놓여서 조금 달라도 된다)
    static func size(_ family: Family, screen: CGSize) -> CGSize {
        let w = Int(min(screen.width, screen.height)), h = Int(max(screen.width, screen.height))
        let same = rows.first(where: { $0.screen.0 == w && $0.screen.1 == h })
        let row = same ?? rows.last(where: { $0.screen.0 <= w }) ?? rows[0]
        let size = family == .medium ? row.medium : row.large
        return CGSize(width: size.0, height: size.1)
    }

    /// 그 위젯에서 지도가 놓이는 자리의 크기
    static func area(_ widget: CGSize) -> CGSize {
        return CGSize(width: widget.width - 2 * side, height: widget.height - band - gap - side)
    }

    // MARK: 이름

    /// 그림 이름의 앞: 크기, 색, 그날의 열쇠(WidgetData.dayKey)
    static func prefix(_ family: Family, _ ink: Ink, _ key: String) -> String {
        return "\(family.rawValue)-\(ink.rawValue)-\(hash(key))-"
    }

    /// 그림 이름. 뒤의 크기가 다르면(화면 확대를 바꿨다) 새로 그린다
    static func id(_ family: Family, _ ink: Ink, _ key: String, _ area: CGSize) -> String {
        return prefix(family, ink, key) + "\(Int(area.width))x\(Int(area.height))"
    }

    /// 앱 화면이 돌려준 이름이 제 꼴인지(파일 이름으로 쓴다)
    static func valid(_ id: String) -> Bool {
        return id.range(of: "^(medium|large)-(light|dark|xmas)-[0-9a-f]{16}-[0-9]{2,4}x[0-9]{2,4}$", options: .regularExpression) != nil && !id.hasSuffix("\n")
    }

    /// FNV-1a 64비트(16진수 열여섯 글자)
    static func hash(_ text: String) -> String {
        var h: UInt64 = 0xcbf2_9ce4_8422_2325
        for byte in text.utf8 { h = (h ^ UInt64(byte)) &* 0x0000_0100_0000_01b3 }
        let hex = String(h, radix: 16)
        return String(repeating: "0", count: 16 - hex.count) + hex
    }

    // MARK: 그려 둘 것

    /// 위젯이 앞으로 보일 날 하나
    struct Day {
        var key: String
        var stops: [String]
        var inks: [Ink]
    }

    /// 이른 날부터: 지금 보이는 날(오늘 수업이 남았으면 오늘, 끝났으면 다음 수업 날), 그 뒤 horizonDays 안의 수업 날.
    /// 위젯은 그날 전날부터(앞 수업 날이 끝나면) 그 그림을 보이므로, 색은 그날과 그 전날의 테마를 다 본다(12월 1일의 지도는 11월 30일 저녁에 라이트로도 보인다)
    static func days(_ d: WidgetData, _ now: Moment) -> [Day] {
        let today = now.startOfDay
        var out: [Day] = []
        func add(_ lessons: [WidgetData.Lesson], _ moments: [Moment]) {
            guard !lessons.isEmpty else { return }
            let wanted = moments.flatMap { inks(d.theme($0)) }
            out.append(Day(key: WidgetData.dayKey(lessons, d.home), stops: lessons.map { $0.b }, inks: Ink.allCases.filter { wanted.contains($0) }))
        }
        var shown = 0 // 지금 보이는 날(yyyymmdd)
        if let t = d.termOn(now), let n = WidgetData.next(t, now) {
            shown = n.day.ymd
            add(t.on(n.day), [now, n.day, eve(n.day, today)])
        }
        for i in 0...horizonDays {
            let day = today.adding(days: i)
            guard day.ymd > shown, let t = d.termOn(day) else { continue }
            add(t.on(day), [day, eve(day, today)])
        }
        return out
    }

    /// day 의 전날. 오늘보다 앞이면 오늘
    private static func eve(_ day: Moment, _ today: Moment) -> Moment {
        let before = day.adding(days: -1)
        return before.date > today.date ? before : today
    }

    /// 그 테마에서 위젯이 쓰는 색(기기 설정을 따르면 둘)
    static func inks(_ theme: WidgetData.Theme) -> [Ink] {
        switch theme {
        case .device: return [.light, .dark]
        case .light: return [.light]
        case .dark: return [.dark]
        case .xmas: return [.xmas]
        }
    }

    /// 그려 둘 그림들, 급한 것부터(놓인 크기의 것, 그 안에서는 이른 날). screen = 화면 크기(점), scale = 그 화면의 1점이 몇 화소인지
    static func wanted(_ d: WidgetData, _ now: Moment, screen: CGSize, scale: Double, placed: Set<Family>) -> [Job] {
        var first: [Job] = [], rest: [Job] = []
        var seen: Set<String> = []
        for (i, day) in days(d, now).enumerated() {
            for family in Family.allCases where placed.contains(family) || i < unplacedDays {
                let area = self.area(size(family, screen: screen))
                let w = Double(area.width), h = Double(area.height)
                let fit = (maxPixels / (w * h)).squareRoot()
                let dots = (Swift.min(3, scale, fit) * 100).rounded(.down) / 100
                for ink in day.inks {
                    let id = self.id(family, ink, day.key, area)
                    guard seen.insert(id).inserted else { continue }
                    let job = Job(id: id, home: d.home, stops: day.stops, w: w, h: h, scale: dots, ink: ink)
                    if placed.contains(family) { first.append(job) } else { rest.append(job) }
                }
            }
        }
        return first + rest
    }
}
