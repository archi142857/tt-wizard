import SwiftUI
import XCTest

/// 위젯 그림을 파일로 찍는다 — 백엔드 update207.
/// 이 PC 에는 맥이 없어서 Actions 의 app 이 찍은 것을 내려받아 본다(Artifacts 의 tt-wizard-ios-shots). 찍을 폴더는 환경 변수 SHOTS 로 받는다(scripts/ios_test.sh).
/// 여기서 보는 것은 그려지는지와 크기뿐이다. 맞게 생겼는지는 사람이 본다.
@MainActor
final class ShotTests: XCTestCase {

    /// 폰마다의 위젯 크기(점): 393×852, 가장 작은 375×667, 가장 큰 430×932
    private struct Phone {
        let name: String
        let small: CGSize
        let medium: CGSize
        let large: CGSize
    }

    private let phones = [
        Phone(name: "393", small: CGSize(width: 158, height: 158), medium: CGSize(width: 338, height: 158), large: CGSize(width: 338, height: 354)),
        Phone(name: "375", small: CGSize(width: 148, height: 148), medium: CGSize(width: 321, height: 148), large: CGSize(width: 321, height: 324)),
        Phone(name: "430", small: CGSize(width: 170, height: 170), medium: CGSize(width: 364, height: 170), large: CGSize(width: 364, height: 382))
    ]

    private let fonts: [CGFloat] = [0.85, 1.3]
    private let rooms = "2동 104-1호, 3동 107호" // 반을 두 건물로 나눈 수업(update237)
    private let winter = Golden.moment("2026-12-28 10:15") // 자료 loose 에서 시간이 정해지지 않은 강의만 있는 학기(update277)

    private enum Tone: String, CaseIterable {
        case light, dark, xmas, plain

        var ink: Ink {
            switch self {
            case .light: return Ink.light
            case .dark: return Ink.dark
            case .xmas: return Ink.xmas
            case .plain: return Ink.plain
            }
        }
    }

    private func data(_ name: String) throws -> WidgetData {
        return try XCTUnwrap(WidgetData.parse(Golden.json(name)), name)
    }

    /// 이름이 긴 수업들: 같은 자료에서 과목명과 강의실만 바꾼다
    private func long(_ d: WidgetData, _ place: String = "301동 102-1호") -> WidgetData {
        var out = d
        for t in out.terms.indices {
            for day in out.terms[t].days.indices {
                for i in out.terms[t].days[day].indices {
                    out.terms[t].days[day][i].name = "인공지능을 위한 선형대수학 2"
                    out.terms[t].days[day][i].place = place
                }
            }
        }
        return out
    }

    // MARK: 찍기

    private func shoot<Content: View>(_ name: String, _ tone: Tone, _ size: CGSize, font: CGFloat = 1, _ content: (Look) -> Content) throws {
        let look = Look(ink: tone.ink, f: font, size: size)
        let dark = tone == .dark || tone == .plain
        let card = ZStack {
            Back(look: look)
            content(look)
        }
        .frame(width: size.width, height: size.height)
        .background(tone == .plain ? Color(white: 0.25) : Color.clear)
        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        .environment(\.colorScheme, dark ? .dark : .light)
        let renderer = ImageRenderer(content: card)
        renderer.scale = 3
        let image = try XCTUnwrap(renderer.uiImage, name)
        XCTAssertEqual(image.size.width, size.width, accuracy: 0.5, name)
        XCTAssertEqual(image.size.height, size.height, accuracy: 0.5, name)
        guard let place = ProcessInfo.processInfo.environment["SHOTS"], !place.isEmpty else { return }
        let png = try XCTUnwrap(image.pngData(), name)
        try png.write(to: URL(fileURLWithPath: place, isDirectory: true).appendingPathComponent(name + ".png"))
    }

    /// 강의실 한 줄: 폭이 모자라면 줄인 것이, 그래도 모자라면 건물만 쓴 것이 그려진다(update239)
    func testPlaceLine() throws {
        let look = Look(ink: Ink.light, f: 1, size: CGSize(width: 158, height: 158))
        func width<Content: View>(_ content: Content, _ room: CGFloat?) throws -> CGFloat {
            let renderer = ImageRenderer(content: content)
            renderer.proposedSize = ProposedViewSize(width: room, height: nil)
            renderer.scale = 3
            return try XCTUnwrap(renderer.uiImage).size.width
        }
        func text(_ text: String, _ points: CGFloat) throws -> CGFloat {
            return try width(Text(text).font(look.font(points)).lineLimit(1), nil)
        }
        func line(_ room: CGFloat) throws -> CGFloat {
            return try width(PlaceLine(look: look, places: WidgetText.places(rooms), points: 13, color: look.ink.text2), room)
        }
        let full = try text(rooms, 13)
        let small = try text(rooms, 13 * 0.9)
        let least = try text(rooms, 13 * 0.85)
        let short = try text("2동, 3동", 13)
        XCTAssertGreaterThan(least, short + 10)
        XCTAssertEqual(try line(full + 1), full, accuracy: 1)
        XCTAssertEqual(try line(small + 1), small, accuracy: 1)
        XCTAssertEqual(try line(least - 5), short, accuracy: 1)
    }

    // MARK: 다음 수업

    func testNext() throws {
        let fall = try data("fall")
        let loose = try data("loose")
        let sample = try XCTUnwrap(WidgetSample.data)
        let moments = [
            ("walk", "2026-10-30 12:00"), ("late", "2026-09-07 11:10"), ("last", "2026-10-30 13:30"),
            ("tomorrow", "2026-10-30 14:15"), ("early", "2026-08-20 09:00"), ("over", "2027-01-28 13:00")
        ]
        for phone in phones {
            for tone in Tone.allCases {
                try shoot("next-\(phone.name)-\(tone.rawValue)", tone, phone.small) { NextView(data: sample, now: WidgetSample.now, look: $0) }
            }
            for font in fonts {
                try shoot("next-\(phone.name)-font\(Int(font * 100))", .light, phone.small, font: font) { NextView(data: sample, now: WidgetSample.now, look: $0) }
            }
            for (name, at) in moments {
                try shoot("next-\(phone.name)-\(name)", .light, phone.small) { NextView(data: fall, now: Golden.moment(at), look: $0) }
            }
            try shoot("next-\(phone.name)-early-font130", .light, phone.small, font: 1.3) { NextView(data: fall, now: Golden.moment("2026-08-20 09:00"), look: $0) }
            try shoot("next-\(phone.name)-long", .light, phone.small) { NextView(data: long(fall), now: Golden.moment("2026-09-07 11:10"), look: $0) }
            try shoot("next-\(phone.name)-rooms", .light, phone.small) { NextView(data: long(fall, rooms), now: Golden.moment("2026-09-07 11:10"), look: $0) }
            try shoot("next-\(phone.name)-none", .light, phone.small) { NextView(data: nil, now: WidgetSample.now, look: $0) }
            try shoot("next-\(phone.name)-untimed", .light, phone.small) { NextView(data: loose, now: self.winter, look: $0) }
        }
    }

    // MARK: 오늘 수업

    func testToday() throws {
        let fall = try data("fall")
        let loose = try data("loose")
        let sample = try XCTUnwrap(WidgetSample.data)
        let busy = Golden.moment("2026-09-07 11:10") // 수업 셋: 지금 둘이 겹치고 다음은 늦는다
        for phone in phones {
            for tone in Tone.allCases {
                try shoot("today-\(phone.name)-\(tone.rawValue)", tone, phone.medium) { TodayView(data: sample, now: WidgetSample.now, look: $0) }
            }
            for font in fonts {
                try shoot("today-\(phone.name)-font\(Int(font * 100))", .light, phone.medium, font: font) { TodayView(data: fall, now: busy, look: $0) }
            }
            try shoot("today-\(phone.name)-busy", .light, phone.medium) { TodayView(data: fall, now: busy, look: $0) }
            try shoot("today-\(phone.name)-large", .light, phone.large) { TodayView(data: fall, now: busy, look: $0) }
            try shoot("today-\(phone.name)-long", .light, phone.medium) { TodayView(data: long(fall), now: busy, look: $0) }
            try shoot("today-\(phone.name)-rooms", .light, phone.medium) { TodayView(data: long(fall, rooms), now: busy, look: $0) }
            try shoot("today-\(phone.name)-holiday", .light, phone.medium) { TodayView(data: fall, now: Golden.moment("2026-09-24 10:00"), look: $0) }
            try shoot("today-\(phone.name)-early", .light, phone.medium) { TodayView(data: fall, now: Golden.moment("2026-08-20 09:00"), look: $0) }
            try shoot("today-\(phone.name)-none", .light, phone.medium) { TodayView(data: nil, now: WidgetSample.now, look: $0) }
            try shoot("today-\(phone.name)-untimed", .light, phone.medium) { TodayView(data: loose, now: self.winter, look: $0) }
        }
    }

    // MARK: 주간 시간표

    func testWeek() throws {
        let fall = try data("fall")
        let loose = try data("loose")
        let plain = try data("plain")
        let sample = try XCTUnwrap(WidgetSample.data)
        let busy = Golden.moment("2026-09-07 11:10")
        for phone in phones {
            for tone in Tone.allCases {
                try shoot("week-\(phone.name)-\(tone.rawValue)", tone, phone.large) { WeekView(data: sample, now: WidgetSample.now, look: $0) }
            }
            for font in fonts {
                try shoot("week-\(phone.name)-font\(Int(font * 100))", .light, phone.large, font: font) { WeekView(data: fall, now: busy, look: $0) }
            }
            try shoot("week-\(phone.name)-overlap", .light, phone.large) { WeekView(data: fall, now: busy, look: $0) }
            try shoot("week-\(phone.name)-long", .light, phone.large) { WeekView(data: long(fall), now: busy, look: $0) }
            try shoot("week-\(phone.name)-tree", .xmas, phone.large) { WeekView(data: fall, now: Golden.moment("2026-12-07 11:10"), look: $0) }
            try shoot("week-\(phone.name)-cls", .dark, phone.large) { WeekView(data: plain, now: Golden.moment("2026-09-07 10:15"), look: $0) }
            try shoot("week-\(phone.name)-none", .light, phone.large) { WeekView(data: nil, now: WidgetSample.now, look: $0) }
            // 시간이 정해지지 않은 강의의 줄(update277): 수업과 섞여 있을 때, 그런 강의만 있을 때, 수만 있는 옛 자료
            for tone in Tone.allCases {
                try shoot("week-\(phone.name)-loose-\(tone.rawValue)", tone, phone.large) { WeekView(data: loose, now: Golden.moment("2026-10-26 12:00"), look: $0) }
            }
            try shoot("week-\(phone.name)-loose-font130", .light, phone.large, font: 1.3) { WeekView(data: loose, now: Golden.moment("2026-10-26 12:00"), look: $0) }
            try shoot("week-\(phone.name)-loose-only", .light, phone.large) { WeekView(data: loose, now: self.winter, look: $0) }
            try shoot("week-\(phone.name)-loose-old", .light, phone.large) { WeekView(data: loose, now: Golden.moment("2027-03-10 10:15"), look: $0) }
        }
    }

    // MARK: 동선 지도

    func testMap() throws {
        let fall = try data("fall")
        let loose = try data("loose")
        let sample = try XCTUnwrap(WidgetSample.data)
        let flat = self.flat(CGSize(width: 314, height: 112))
        for phone in phones {
            for tone in Tone.allCases {
                try shoot("map-\(phone.name)-\(tone.rawValue)", tone, phone.medium) { MapView(data: sample, now: WidgetSample.now, look: $0, picture: .sample) }
                try shoot("map-\(phone.name)-\(tone.rawValue)-large", tone, phone.large) { MapView(data: sample, now: WidgetSample.now, look: $0, picture: .sample) }
            }
            try shoot("map-\(phone.name)-source", .light, phone.medium) { MapView(data: sample, now: WidgetSample.now, look: $0, picture: .image(flat)) }
            try shoot("map-\(phone.name)-early", .light, phone.medium) { MapView(data: fall, now: Golden.moment("2026-08-20 09:00"), look: $0, picture: .image(flat)) }
            try shoot("map-\(phone.name)-missing", .light, phone.medium) { MapView(data: sample, now: WidgetSample.now, look: $0, picture: .missing) }
            try shoot("map-\(phone.name)-nothing", .light, phone.large) { MapView(data: sample, now: WidgetSample.now, look: $0, picture: .nothing) }
            try shoot("map-\(phone.name)-untimed", .light, phone.medium) { MapView(data: loose, now: self.winter, look: $0, picture: .missing) }
        }
    }

    /// 앱이 그려 넘긴 지도 자리에 놓는 한 색 그림(출처 글이 놓이는 자리를 보려고)
    private func flat(_ size: CGSize) -> UIImage {
        return UIGraphicsImageRenderer(size: size).image { context in
            UIColor(white: 0.88, alpha: 1).setFill()
            context.fill(CGRect(origin: .zero, size: size))
        }
    }

    /// 보기 그림이 묶음에 들어 있다(위젯 묶음과 시험 묶음에 같은 파일을 넣는다)
    func testSampleMapsAreBundled() {
        for name in ["MapSample", "MapSampleLarge"] {
            XCTAssertNotNil(UIImage(named: name, in: Bundle(for: ShotTests.self), compatibleWith: nil), name)
        }
    }
}
