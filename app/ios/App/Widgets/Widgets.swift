import SwiftUI
import UIKit
import WidgetKit

// 홈 화면 위젯 — 백엔드 update207. 안드로이드와 같은 네 가지다: 다음 수업(작게), 오늘 수업(중간, 크게), 주간 시간표(크게), 동선 지도(중간, 크게).
// 자료는 앱이 앱 그룹 폴더에 둔 파일(WidgetStore)만 읽는다. 네트워크를 쓰지 않고, 아무것도 쓰지 않는다.
// 무엇을 언제 보일지는 Shared, 그림은 WidgetViews.swift, 이 파일은 시스템과 잇는 곳이다. docs/app.md '홈 화면 위젯 (iOS)'

@main
struct AllWidgets: WidgetBundle {
    var body: some Widget {
        NextWidget()
        TodayWidget()
        WeekWidget()
        MapWidget()
    }
}

struct NextWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetKind.next.rawValue, provider: Provider(kind: .next)) { entry in
            Screen(kind: .next, entry: entry)
        }
        .configurationDisplayName("다음 수업")
        .description("다음 수업의 시간, 강의실과 출발 시각")
        .supportedFamilies([.systemSmall])
        .contentMarginsDisabled()
    }
}

struct TodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetKind.today.rawValue, provider: Provider(kind: .today)) { entry in
            Screen(kind: .today, entry: entry)
        }
        .configurationDisplayName("오늘 수업")
        .description("오늘 수업과 걷는 시간")
        .supportedFamilies([.systemMedium, .systemLarge])
        .contentMarginsDisabled()
    }
}

struct WeekWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetKind.week.rawValue, provider: Provider(kind: .week)) { entry in
            Screen(kind: .week, entry: entry)
        }
        .configurationDisplayName("주간 시간표")
        .description("대표 시간표의 한 주")
        .supportedFamilies([.systemLarge])
        .contentMarginsDisabled()
    }
}

struct MapWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetKind.map.rawValue, provider: Provider(kind: .map)) { entry in
            Screen(kind: .map, entry: entry)
        }
        .configurationDisplayName("동선 지도")
        .description("그날 걷는 길과 강의실 위치")
        .supportedFamilies([.systemMedium, .systemLarge])
        .contentMarginsDisabled()
    }
}

// MARK: 언제 무엇을

struct WidgetEntry: TimelineEntry {
    let date: Date
    let data: WidgetData?
    var sample: Bool = false // 고르는 화면의 지어낸 보기
}

struct Provider: TimelineProvider {
    let kind: WidgetKind

    private var sample: WidgetEntry {
        return WidgetEntry(date: Date(), data: WidgetSample.data, sample: true)
    }

    func placeholder(in context: Context) -> WidgetEntry {
        return sample
    }

    /// 고르는 화면: 보일 수업이 있으면 제 시간표, 없으면 지어낸 보기
    func getSnapshot(in context: Context, completion: @escaping (WidgetEntry) -> Void) {
        let data = WidgetStore.shared.read()
        let now = Moment(Date())
        completion(context.isPreview && !shows(data, now, context.family) ? sample : WidgetEntry(date: now.date, data: data))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<WidgetEntry>) -> Void) {
        let data = WidgetStore.shared.read()
        let now = Moment(Date())
        let plan: WidgetTimeline.Plan
        switch kind {
        case .next, .today: plan = WidgetTimeline.changes(data, now)
        case .week: plan = WidgetTimeline.week(data, now)
        case .map: plan = WidgetTimeline.map(data, now)
        }
        let policy: TimelineReloadPolicy
        if let reload = plan.reload { policy = .after(reload) } else { policy = .never }
        completion(Timeline(entries: plan.dates.map { WidgetEntry(date: $0, data: data) }, policy: policy))
    }

    private func shows(_ data: WidgetData?, _ now: Moment, _ family: WidgetFamily) -> Bool {
        guard let d = data, let t = d.termOn(now), let n = WidgetData.next(t, now) else { return false }
        guard kind == .map else { return true }
        let found = WidgetStore.shared.map(family == .systemLarge ? .large : .medium, .light, WidgetData.dayKey(t.on(n.day), d.home))
        if case .picture = found { return true }
        return false
    }
}

// MARK: 어떻게

/// 위젯 하나: 그리는 때와 테마, 기기 설정으로 색과 크기를 골라 그림에 넘긴다
struct Screen: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.widgetRenderingMode) private var mode
    @Environment(\.showsWidgetContainerBackground) private var onCard
    @Environment(\.widgetFamily) private var family
    @ScaledMetric(relativeTo: .footnote) private var unit: CGFloat = 1

    private let kind: WidgetKind
    private let data: WidgetData?
    private let now: Moment
    private let sample: Bool

    init(kind: WidgetKind, entry: WidgetEntry) {
        self.kind = kind
        data = entry.data
        now = entry.sample ? WidgetSample.now : Moment(entry.date)
        sample = entry.sample
    }

    var body: some View {
        GeometryReader { box in
            content(look(box.size))
        }
        .containerBackground(for: .widget) {
            Back(look: look(.zero))
        }
        .widgetURL(WidgetText.url(address))
    }

    /// 테마와 기기의 다크 모드로 고른 색의 이름
    private var name: WidgetMaps.Ink {
        return Ink.name(data?.theme(now) ?? .device, dark: scheme == .dark)
    }

    private func look(_ size: CGSize) -> Look {
        let ink: Ink
        if mode != .fullColor {
            ink = .plain // 시스템이 한 색으로 칠한다
        } else if !onCard {
            ink = .dark // 바탕을 뺀 스탠바이: 검은 화면 위
        } else {
            ink = Ink.of(name)
        }
        return Look(ink: ink, f: Look.scale(unit), size: size)
    }

    @ViewBuilder
    private func content(_ look: Look) -> some View {
        switch kind {
        case .next: NextView(data: data, now: now, look: look)
        case .today: TodayView(data: data, now: now, look: look)
        case .week: WeekView(data: data, now: now, look: look)
        case .map: MapView(data: data, now: now, look: look, picture: picture)
        }
    }

    private var picture: MapView.Picture {
        if sample { return .sample }
        guard let d = data, let t = d.termOn(now), let n = WidgetData.next(t, now) else { return .missing }
        switch WidgetStore.shared.map(family == .systemLarge ? .large : .medium, name, WidgetData.dayKey(t.on(n.day), d.home)) {
        case .picture(let file):
            guard let image = UIImage(contentsOfFile: file.path) else { return .missing }
            return .image(image)
        case .nothing: return .nothing
        case .missing: return .missing
        }
    }

    /// 누르면 여는 앱 화면. 다음 수업은 그 수업, 오늘 수업과 동선 지도는 보이는 날의 동선 지도, 주간 시간표는 내 시간표.
    /// 오늘 수업의 행과 주간 시간표의 칸은 제 주소가 따로 있다(Link. 작은 위젯은 누르는 곳이 하나뿐이다)
    private var address: String {
        guard !sample, let t = data?.termOn(now) else { return WidgetData.openBase }
        let next = WidgetData.next(t, now)
        switch kind {
        case .next:
            guard let n = next else { return WidgetData.openUrl(t.sem, -1) }
            return WidgetData.itemUrl(t.sem, t.id, n.lesson.key)
        case .today:
            let day = t.on(now.startOfDay).isEmpty ? next?.day.weekday : now.weekday
            return WidgetData.openUrl(t.sem, day ?? -1)
        case .week:
            return WidgetData.openUrl(t.sem, -1)
        case .map:
            return WidgetData.openUrl(t.sem, next?.day.weekday ?? -1)
        }
    }
}
