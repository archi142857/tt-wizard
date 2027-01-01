import SwiftUI
import UIKit
import WidgetKit

// 홈 화면 위젯 네 개의 그림 — 백엔드 update207. 안드로이드 위젯(WidgetViews.java, layout/widget_*.xml, WeekBitmap.java)과 같은 글·색·크기다.
// 여기서는 받은 자료와 색으로 그리기만 한다. 시각, 크기, 테마를 고르는 일은 Widgets.swift 가 한다(그래서 시험이 같은 그림을 파일로 찍을 수 있다. Tests/ShotTests.swift).
// 아이폰에서 다른 것:
//   글자는 기기 글자 크기를 따르되 0.85~1.3배다(Look.f). 작은 위젯은 안드로이드보다 낮아서 시각과 강의실을 한 줄로 합친다
//   카드와 머리 띠의 색은 시스템이 빼는 바탕(Back)에 있다. 스탠바이와 홈 화면 색조에서는 글만 남는다

/// 위젯 하나를 그리는 데 드는 것: 색 한 벌, 글자 배율, 위젯 크기(점)
struct Look {
    let ink: Ink
    let f: CGFloat
    let size: CGSize

    static func scale(_ unit: CGFloat) -> CGFloat {
        return min(1.3, max(0.85, unit))
    }

    func font(_ points: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        return Font.system(size: points * f, weight: weight)
    }

    /// 머리 띠의 높이
    var band: CGFloat { 16 * f + 12 }
}

// MARK: 함께 쓰는 것

/// 위젯의 바탕: 머리 띠와 카드
struct Back: View {
    let look: Look

    var body: some View {
        VStack(spacing: 0) {
            look.ink.band.frame(height: look.band)
            look.ink.card
        }
    }
}

/// 머리 띠의 글: 과목 점(있으면), 제목, 오른쪽의 흐린 글(있으면). 제목은 늘어놓은 것 가운데 폭에 드는 첫째다
struct Band: View {
    let look: Look
    let side: CGFloat
    let titles: [String]
    var right: String = ""
    var dot: Color?

    var body: some View {
        HStack(spacing: 8) {
            HStack(spacing: 5) {
                if let dot = dot {
                    Circle()
                        .fill(dot)
                        .frame(width: 8, height: 8)
                        .padding(1)
                        .background(Circle().fill(look.ink.card))
                        .padding(.leading, -1)
                        .accessibilityHidden(true)
                }
                ViewThatFits(in: .horizontal) {
                    ForEach(titles, id: \.self) { title in
                        Text(title)
                            .font(look.font(13, .bold))
                            .foregroundStyle(look.ink.onBand)
                            .lineLimit(1)
                    }
                }
            }
            .layoutPriority(1)
            Spacer(minLength: 0)
            if !right.isEmpty {
                Text(right)
                    .font(look.font(12))
                    .foregroundStyle(look.ink.onBand3)
                    .lineLimit(1)
                    .layoutPriority(titles.count > 1 ? 2 : 0) // 줄일 수 있는 제목이면 오른쪽 글부터 자리를 잡는다
            }
        }
        .padding(.horizontal, side)
        .frame(height: look.band)
    }
}

/// 앱 아래 탭의 시간표 아이콘(24 격자)
struct TimetableIcon: Shape {
    func path(in rect: CGRect) -> Path {
        var p = Path()
        p.addRoundedRect(in: CGRect(x: 3.5, y: 4.5, width: 17, height: 16), cornerSize: CGSize(width: 2.5, height: 2.5))
        p.move(to: CGPoint(x: 3.5, y: 9.5))
        p.addLine(to: CGPoint(x: 20.5, y: 9.5))
        p.move(to: CGPoint(x: 9.2, y: 9.5))
        p.addLine(to: CGPoint(x: 9.2, y: 20.5))
        p.move(to: CGPoint(x: 14.8, y: 9.5))
        p.addLine(to: CGPoint(x: 14.8, y: 20.5))
        return p.applying(CGAffineTransform(scaleX: rect.width / 24, y: rect.height / 24))
    }
}

/// 앱 아래 탭의 동선 탐색 아이콘(24 격자): 두 점을 잇는 길
struct RouteIcon: Shape {
    func path(in rect: CGRect) -> Path {
        var p = Path()
        p.addEllipse(in: CGRect(x: 2.5, y: 5, width: 4, height: 4))
        p.addEllipse(in: CGRect(x: 17.5, y: 5, width: 4, height: 4))
        p.move(to: CGPoint(x: 4.5, y: 9))
        p.addCurve(to: CGPoint(x: 8.25, y: 19), control1: CGPoint(x: 4.5, y: 15), control2: CGPoint(x: 6.4, y: 19))
        p.addCurve(to: CGPoint(x: 12, y: 11.5), control1: CGPoint(x: 10.1, y: 19), control2: CGPoint(x: 12, y: 11.5))
        p.addCurve(to: CGPoint(x: 15.75, y: 19), control1: CGPoint(x: 12, y: 11.5), control2: CGPoint(x: 13.9, y: 19))
        p.addCurve(to: CGPoint(x: 19.5, y: 9), control1: CGPoint(x: 17.6, y: 19), control2: CGPoint(x: 19.5, y: 15))
        return p.applying(CGAffineTransform(scaleX: rect.width / 24, y: rect.height / 24))
    }
}

/// 보일 것이 없을 때: 아이콘, 지금 상태 한 문장, 있으면 그 아래 한 줄이나 '내 시간표 열기'
struct Blank: View {
    let look: Look
    let message: String
    var sub: String = ""
    var action: Bool = false
    var route: Bool = false

    private let pen = StrokeStyle(lineWidth: 2.3, lineCap: .round, lineJoin: .round)

    var body: some View {
        VStack(spacing: 0) {
            ZStack {
                if route {
                    RouteIcon().stroke(look.ink.text3, style: pen)
                } else {
                    TimetableIcon().stroke(look.ink.text3, style: pen)
                }
            }
            .frame(width: 28, height: 28)
            .accessibilityHidden(true)
            Text(message)
                .font(look.font(14))
                .foregroundStyle(look.ink.text2)
                .multilineTextAlignment(.center)
                .lineLimit(3)
                .padding(.top, 8)
            if !sub.isEmpty {
                Text(sub)
                    .font(look.font(13))
                    .foregroundStyle(look.ink.text2)
                    .lineLimit(1)
                    .padding(.top, 2)
            } else if action {
                Text(WidgetText.open)
                    .font(look.font(14, .bold))
                    .foregroundStyle(look.ink.accent)
                    .lineLimit(1)
                    .padding(.top, 8)
            }
        }
        .padding(.horizontal, 16)
        .padding(.bottom, 6)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

/// 강의실이 든 한 줄(다음 수업, 오늘 수업의 행): 놓아 볼 글들(WidgetText.places, timePlaces, rowLines) 가운데 폭에 드는 첫째. VoiceOver 가 읽는 글은 그 둘레에 강의실까지 다 있다(saidNext, saidRow)
struct PlaceLine: View {
    let look: Look
    let places: [WidgetText.Place]
    let points: CGFloat
    let color: Color

    var body: some View {
        ViewThatFits(in: .horizontal) {
            ForEach(places.indices, id: \.self) { i in
                Text(places[i].text)
                    .font(look.font(points * CGFloat(places[i].scale)))
                    .foregroundStyle(color)
                    .lineLimit(1)
            }
        }
    }
}

// MARK: 다음 수업

struct NextView: View {
    let data: WidgetData?
    let now: Moment
    let look: Look

    private let side: CGFloat = 14

    var body: some View {
        let term = data?.termOn(now)
        let problem = WidgetText.problem(data, term)
        let next = problem == nil ? term.flatMap { WidgetData.next($0, now) } : nil
        VStack(spacing: 0) {
            if let t = term, let n = next {
                Band(look: look, side: side, titles: WidgetText.captions(t, n, now), dot: look.ink.dot(n.lesson, byCls: data?.colors == "cls"))
                NextBody(look: look, lesson: n.lesson, hero: WidgetText.hero(WidgetData.hero(t, n)))
                    .padding(.horizontal, side)
                    .padding(.bottom, side)
            } else {
                Band(look: look, side: side, titles: [term?.label ?? "다음 수업"])
                Blank(look: look, message: problem ?? WidgetText.over, action: problem != nil && data != nil)
            }
        }
        .frame(width: look.size.width, height: look.size.height, alignment: .top)
    }
}

/// 다음 수업의 몸: 과목명, 시각과 강의실, 출발 시각 블록. 높이가 모자라면 덜 중요한 것부터 줄인다
struct NextBody: View {
    let look: Look
    let lesson: WidgetData.Lesson
    let hero: WidgetText.Hero

    private struct Page {
        var lines: Int = 1 // 과목명의 줄 수
        var apart: Bool = false // 시각과 강의실을 두 줄로
        var detail: Bool = true // 시각과 강의실
        var under: Bool = true // 블록의 아래 줄
        var tight: Bool = false // 큰 줄과 여백을 조금 작게
    }

    var body: some View {
        ViewThatFits(in: .vertical) {
            page(Page(lines: 2, apart: true))
            page(Page(apart: true))
            page(Page(lines: 2))
            page(Page())
            page(Page(tight: true))
            page(Page(under: false))
            page(Page(under: false, tight: true))
            page(Page(detail: false, under: false, tight: true))
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(WidgetText.saidNext(lesson, hero)) // 자리가 모자라 뺀 줄까지 읽는다(update243)
    }

    private func page(_ p: Page) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(p.lines > 1 ? glued : lesson.name)
                .font(look.font(16, .bold))
                .foregroundStyle(look.ink.text)
                .lineLimit(p.lines)
                .padding(.top, p.tight ? 2 : 5)
            if p.detail {
                details(p.apart).padding(.top, p.tight ? 0 : 1)
            }
            Spacer(minLength: p.tight ? 3 : 4)
            block(p)
        }
    }

    /// 과목명 끝의 짧은 번호가 혼자 다음 줄로 가지 않게
    private var glued: String {
        let width = look.size.width - 28
        let font = UIFont.systemFont(ofSize: 16 * look.f, weight: .bold)
        return WidgetData.glueTail(lesson.name) { text in
            (text as NSString).size(withAttributes: [.font: font]).width <= width - 1
        }
    }

    @ViewBuilder
    private func details(_ apart: Bool) -> some View {
        if lesson.place.isEmpty {
            line(WidgetText.range(lesson))
        } else if apart {
            VStack(alignment: .leading, spacing: 1) {
                line(WidgetText.range(lesson))
                PlaceLine(look: look, places: WidgetText.places(lesson.place), points: 13, color: look.ink.text2)
            }
        } else {
            PlaceLine(look: look, places: WidgetText.timePlaces(lesson), points: 13, color: look.ink.text2)
        }
    }

    private func line(_ text: String) -> some View {
        Text(text)
            .font(look.font(13))
            .foregroundStyle(look.ink.text2)
            .lineLimit(1)
    }

    private func block(_ p: Page) -> some View {
        VStack(spacing: 1) {
            big(p.tight ? 26 : 32)
            if p.under {
                underLine
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 8)
        .padding(.vertical, p.tight ? 5 : 8)
        .background(look.ink.accentWeak, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    /// 큰 줄: 수는 크게, 낱말은 그 반(12 아래로는 안 내린다). 폭이 모자라면 줄인다(잘린 시각은 틀린 시각으로 읽힌다)
    private func big(_ points: CGFloat) -> some View {
        let word = look.font(max(12, points / 2), .bold)
        let before = Text(hero.before).font(word)
        let number = Text(hero.number).font(look.font(points, .bold).monospacedDigit())
        let after = Text(hero.after).font(word)
        return Text("\(before)\(number)\(after)")
            .foregroundStyle(look.ink.accent)
            .lineLimit(1)
            .minimumScaleFactor(0.5)
    }

    /// 블록의 아래 줄: '25동에서'와 '5분 지각'. 폭이 모자라면 지각만
    @ViewBuilder
    private var underLine: some View {
        if !hero.late.isEmpty {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 6) {
                    if !hero.small.isEmpty {
                        small(hero.small, look.ink.text2, .regular)
                    }
                    small(hero.late, look.ink.danger, .bold)
                }
                small(hero.late, look.ink.danger, .bold)
            }
        } else if !hero.small.isEmpty {
            small(hero.small, look.ink.text2, .regular)
        }
    }

    private func small(_ text: String, _ color: Color, _ weight: Font.Weight) -> some View {
        Text(text)
            .font(look.font(13, weight))
            .foregroundStyle(color)
            .lineLimit(1)
    }
}

// MARK: 오늘 수업

struct TodayView: View {
    let data: WidgetData?
    let now: Moment
    let look: Look

    private let side: CGFloat = 14

    var body: some View {
        let term = data?.termOn(now)
        let problem = WidgetText.problem(data, term)
        VStack(spacing: 0) {
            Band(look: look, side: side, titles: [WidgetText.today(now)], right: term?.title ?? "")
            if let t = term, problem == nil {
                let lessons = t.on(now.startOfDay)
                if lessons.isEmpty {
                    Blank(look: look, message: WidgetText.noClass(t, now), sub: WidgetText.nextLine(WidgetData.next(t, now)))
                } else {
                    TodayRows(look: look, side: side, byCls: data?.colors == "cls", term: t, lessons: lessons, minute: now.minute)
                }
            } else {
                Blank(look: look, message: problem ?? WidgetText.noTerm, action: data != nil)
            }
        }
        .frame(width: look.size.width, height: look.size.height, alignment: .top)
    }
}

struct TodayRows: View {
    let look: Look
    let side: CGFloat
    let byCls: Bool
    let term: WidgetData.Term
    let lessons: [WidgetData.Lesson]
    let minute: Int

    /// 보일 행: 위젯 높이에 들어가는 만큼
    private var shown: Range<Int> {
        let room = look.size.height - look.band - 6 - side
        let row = 6 + 34 * look.f // 위아래 3 과 두 줄(14, 12)과 그 사이 3
        let more = 4 + 15 * look.f // '외 n개' 줄
        let fit = max(1, Int(room / row))
        let withMore = max(1, Int((room - more) / row))
        return WidgetData.rowsToShow(lessons, minute, fit, withMore: withMore)
    }

    var body: some View {
        let range = shown
        VStack(alignment: .leading, spacing: 0) {
            ForEach(range, id: \.self) { i in
                Link(destination: WidgetText.url(WidgetData.itemUrl(term.sem, term.id, lessons[i].key))) {
                    TodayRow(look: look, lesson: lessons[i], dot: look.ink.dot(lessons[i], byCls: byCls), minute: minute)
                }
            }
            if range.upperBound < lessons.count {
                Text(WidgetText.more(lessons.count - range.upperBound))
                    .font(look.font(12))
                    .foregroundStyle(look.ink.text3)
                    .lineLimit(1)
                    .padding(.top, 4)
            }
            Spacer(minLength: 0)
        }
        .padding(.top, 6)
        .padding(.horizontal, side)
    }
}

/// 행 하나: 과목 막대, 과목명, 강의실과 걷기, 오른쪽에 시각. 끝난 수업은 흐리게
struct TodayRow: View {
    let look: Look
    let lesson: WidgetData.Lesson
    let dot: Color
    let minute: Int

    private var past: Bool { lesson.end <= minute }
    private var current: Bool { lesson.start <= minute && minute < lesson.end }
    private var late: String { past ? "" : WidgetText.late(lesson.late) }

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            VStack(alignment: .leading, spacing: 3) {
                Text(lesson.name)
                    .font(look.font(14, past ? .regular : .bold))
                    .foregroundStyle(past ? look.ink.text3 : look.ink.text)
                    .lineLimit(1)
                sub
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            VStack(alignment: .trailing, spacing: 3) {
                Text(WidgetText.range(lesson))
                    .font(look.font(12))
                    .foregroundStyle(past ? look.ink.text3 : look.ink.text2)
                    .lineLimit(1)
                if current {
                    Text(WidgetText.nowTag)
                        .font(look.font(12, .bold))
                        .foregroundStyle(look.ink.accent)
                        .padding(.horizontal, 5)
                        .padding(.vertical, 1)
                        .background(look.ink.accentWeak, in: RoundedRectangle(cornerRadius: 4, style: .continuous))
                }
            }
            .fixedSize()
        }
        .multilineTextAlignment(.leading) // Link 안의 글은 그냥 두면 가운데로 맞춘다
        .padding(.leading, 12)
        .overlay(alignment: .leading) {
            RoundedRectangle(cornerRadius: 2)
                .fill(dot)
                .frame(width: 4)
                .opacity(past ? 0.4 : 1)
        }
        .padding(.vertical, 3)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(WidgetText.saidRow(lesson, late: late, current: current)) // 자리가 모자라 뺀 조각까지 읽는다(update243)
    }

    @ViewBuilder
    private var sub: some View {
        let lines = WidgetText.rowLines(lesson)
        if !late.isEmpty || !lines[0].text.isEmpty {
            HStack(spacing: 8) {
                if !late.isEmpty {
                    Text(late)
                        .font(look.font(12, .bold))
                        .foregroundStyle(look.ink.danger)
                        .lineLimit(1)
                }
                PlaceLine(look: look, places: lines, points: 12, color: look.ink.text3)
            }
        }
    }
}

// MARK: 주간 시간표

struct WeekView: View {
    let data: WidgetData?
    let now: Moment
    let look: Look

    private let side: CGFloat = 12

    var body: some View {
        let term = data?.termOn(now)
        let problem = WidgetText.weekProblem(data, term)
        VStack(spacing: 0) {
            Band(look: look, side: side, titles: [term?.label ?? "주간 시간표"], right: term?.title ?? "")
            if let t = term, problem == nil {
                let byCls = data?.colors == "cls"
                let width = look.size.width - 2 * side
                let rows = WidgetData.WeekRows(t, room: Double(look.size.height - look.band - 6 - side), foot: Double(side), font: Double(look.f))
                WeekCells(look: look, byCls: byCls, term: t, now: now, hours: rows.hours, width: width, height: CGFloat(rows.grid))
                    .padding(.top, 6)
                ForEach(0..<rows.shown, id: \.self) { i in
                    WeekRow(look: look, byCls: byCls, term: t, index: i, rows: rows, width: width)
                }
            } else {
                Blank(look: look, message: problem ?? WidgetText.noTerm, action: problem != WidgetText.noData) // '앱을 열면 …'은 문장이 할 일을 말한다
            }
        }
        .frame(width: look.size.width, height: look.size.height, alignment: .top)
    }
}

/// 격자 아래의 시간이 정해지지 않은 강의 하나(update277, 디자인 12/27. 안드로이드의 WeekBitmap.drawRows 와 같다): 색 점과 과목명, 다 못 보이면 마지막 줄 오른쪽 끝에 '외 n개'.
/// 점은 지름 8 이고 오른쪽 끝이 시각 숫자의 오른쪽 끝과 같다. 과목명은 칸 글자의 왼쪽 끝에서 시작한다. 누르면 그 강의를 연다
struct WeekRow: View {
    let look: Look
    let byCls: Bool
    let term: WidgetData.Term
    let index: Int
    let rows: WidgetData.WeekRows
    let width: CGFloat

    var body: some View {
        let item = term.untimedItems[index]
        let rest = index == rows.shown - 1 ? rows.more : 0
        let area = rows.hit(index)
        let gutter = 16 * look.f
        Link(destination: WidgetText.url(WidgetData.itemUrl(term.sem, term.id, item.key))) {
            HStack(spacing: 0) {
                Text(item.name)
                    .font(look.font(12, .bold))
                    .foregroundStyle(look.ink.text)
                    .lineLimit(1)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if rest > 0 {
                    Text(WidgetText.more(rest))
                        .font(look.font(12))
                        .foregroundStyle(look.ink.text3)
                        .lineLimit(1)
                        .fixedSize()
                        .padding(.leading, 8)
                }
            }
            .padding(.leading, gutter + 4.5)
            .frame(width: width, height: CGFloat(rows.row))
            .overlay(alignment: .leading) {
                Circle()
                    .fill(look.ink.dot(item, byCls: byCls))
                    .frame(width: 8, height: 8)
                    .padding(.leading, gutter - 11)
            }
            .padding(.top, CGFloat(rows.top(index) - area.0))
            .frame(height: CGFloat(area.1 - area.0), alignment: .top)
            .contentShape(Rectangle())
        }
        .accessibilityLabel(WidgetText.saidUntimed(item.name, rest: rest))
    }
}

/// 한 주의 격자. 자리는 안드로이드와 같은 셈(WidgetData.WeekGrid)으로 정한다
struct WeekCells: View {
    let look: Look
    let byCls: Bool
    let term: WidgetData.Term
    let now: Moment
    let hours: (Int, Int)
    let width: CGFloat
    let height: CGFloat

    @Environment(\.displayScale) private var displayScale

    private var grid: WidgetData.WeekGrid {
        return WidgetData.WeekGrid(term, hours: hours, width: Double(width), height: Double(height), font: Double(look.f))
    }

    /// 오늘이 몇째 열인지. 이 학기가 아니거나 보이지 않는 요일이면 -1
    private var todayColumn: Int {
        let day = now.ymd
        return term.from <= day && day <= term.to && now.weekday < WidgetData.dayCount(term) ? now.weekday : -1
    }

    var body: some View {
        let g = grid
        let today = todayColumn
        let line = WidgetData.nowLine(term, WidgetData.nowLineTime(now), hours)
        ZStack(alignment: .topLeading) {
            if today >= 0 {
                look.ink.accentWeak
                    .frame(width: CGFloat(g.colW), height: height)
                    .padding(.leading, column(g, today))
            }
            ForEach(0..<g.days, id: \.self) { day in
                letter(g, day, today)
            }
            hourLines(g)
                .fill(look.ink.line)
                .accessibilityHidden(true)
            ForEach(g.hours.0..<g.hours.1, id: \.self) { hour in
                hourLabel(g, hour)
            }
            ForEach(0..<g.days, id: \.self) { day in
                WeekDay(look: look, byCls: byCls, term: term, day: day, grid: g)
            }
            if line >= 0 && today >= 0 {
                nowLine(g, today, line)
            }
        }
        .frame(width: width, height: height, alignment: .topLeading)
    }

    private func column(_ g: WidgetData.WeekGrid, _ day: Int) -> CGFloat {
        return CGFloat(g.gutter + Double(day) * g.colW)
    }

    private func letter(_ g: WidgetData.WeekGrid, _ day: Int, _ today: Int) -> some View {
        Text(WidgetText.shortDays[day])
            .font(look.font(10, day == today ? .bold : .regular))
            .foregroundStyle(day == today ? look.ink.accent : look.ink.text3)
            .lineLimit(1)
            .frame(width: CGFloat(g.colW), height: CGFloat(g.head))
            .padding(.leading, column(g, day))
            .accessibilityHidden(true)
    }

    private func hourLabel(_ g: WidgetData.WeekGrid, _ hour: Int) -> some View {
        Text(String(hour))
            .font(look.font(8.5))
            .foregroundStyle(look.ink.text3)
            .lineLimit(1)
            .fixedSize()
            .frame(width: CGFloat(g.gutter) - 3, alignment: .trailing)
            .padding(.top, CGFloat(g.y(hour * 60)))
            .accessibilityHidden(true)
    }

    /// 시각 선(0.75, 화소에 맞춘다). 칸 뒤에는 긋지 않는다: 색조로 꾸민 홈 화면에서는 칸이 비쳐서 선이 글을 지나간다
    private func hourLines(_ g: WidgetData.WeekGrid) -> Path {
        let cells = (0..<g.days).flatMap { day -> [CGRect] in
            let lessons = term.days[day]
            let lanes = WidgetData.lanes(lessons)
            return lessons.indices.map { i in g.box(day, lessons[i], lanes[i]) }
        }.sorted { $0.minX < $1.minX }
        let thick = max(1, (0.75 * displayScale).rounded()) / displayScale
        var path = Path()
        for hour in g.hours.0...g.hours.1 {
            let y = min((CGFloat(g.y(hour * 60)) * displayScale).rounded() / displayScale, height - thick)
            var x = CGFloat(g.gutter)
            for cell in cells where cell.minY + 2 < y && y + 2 < cell.maxY {
                if x < cell.minX { path.addRect(CGRect(x: x, y: y, width: cell.minX - x, height: thick)) }
                x = max(x, cell.maxX)
            }
            if x < width { path.addRect(CGRect(x: x, y: y, width: width - x, height: thick)) }
        }
        return path
    }

    /// 지금 줄: 오늘 열 너비의 붉은 2 굵기, 위아래로 바탕색 1씩
    private func nowLine(_ g: WidgetData.WeekGrid, _ today: Int, _ minute: Int) -> some View {
        VStack(spacing: 0) {
            look.ink.card.frame(height: 1)
            look.ink.danger.frame(height: 2)
            look.ink.card.frame(height: 1)
        }
        .frame(width: CGFloat(g.colW), height: 4)
        .padding(.leading, column(g, today))
        .padding(.top, max(0, CGFloat(g.y(minute)) - 2))
        .accessibilityHidden(true)
    }
}

/// 하루의 수업 칸들. 누르면 그 수업을 연다
struct WeekDay: View {
    let look: Look
    let byCls: Bool
    let term: WidgetData.Term
    let day: Int
    let grid: WidgetData.WeekGrid

    var body: some View {
        let lessons = term.days[day]
        let lanes = WidgetData.lanes(lessons)
        ForEach(lessons.indices, id: \.self) { i in
            let box = grid.box(day, lessons[i], lanes[i])
            Link(destination: WidgetText.url(WidgetData.itemUrl(term.sem, term.id, lessons[i].key))) {
                WeekCell(look: look, lesson: lessons[i], ink: look.ink.cell(lessons[i], byCls: byCls), size: box.size)
            }
            .accessibilityLabel("\(WidgetText.shortDays[day]) \(WidgetText.said(lessons[i]))")
            .padding(.leading, box.minX)
            .padding(.top, box.minY)
        }
    }
}

/// 칸 하나: 과목명(들어가는 만큼 줄), 자리가 남으면 강의실.
/// 줄은 여기서 재어 나눈다: Text 에 맡기면 겹친 수업의 반 칸에는 … 만 남고, 강의실은 호가 잘려 다른 호로 읽힌다
struct WeekCell: View {
    let look: Look
    let lesson: WidgetData.Lesson
    let ink: Ink.Cell
    let size: CGSize

    private struct Page {
        var side: CGFloat = 3
        var pad: CGFloat = 3 // 위아래 여백
        var name: [String] = []
        var place: String = ""
        var small: CGFloat = 8.5 // 강의실의 글자 크기
    }

    var body: some View {
        let p = page
        VStack(alignment: .leading, spacing: 1.5) {
            if !p.name.isEmpty {
                Text(p.name.joined(separator: "\n"))
                    .font(look.font(9.5, .bold))
                    .foregroundStyle(ink.name)
                    .lineLimit(p.name.count)
                    .fixedSize()
            }
            if !p.place.isEmpty {
                Text(p.place)
                    .font(look.font(p.small))
                    .foregroundStyle(ink.place)
                    .lineLimit(1)
                    .fixedSize()
            }
        }
        .multilineTextAlignment(.leading) // Link 안의 글은 그냥 두면 가운데로 맞춘다
        .padding(.horizontal, p.side)
        .padding(.vertical, p.pad)
        .frame(width: size.width, height: size.height, alignment: .topLeading)
        .background(ink.fill)
        .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
    }

    private var page: Page {
        let points = 9.5 * look.f
        let narrow = size.width < 3 * points + 6 // 세 글자가 안 들어가는 칸: 여백을 줄이고 줄을 모두 과목명에 쓴다
        var p = Page()
        if narrow { p.side = 1.5 }
        let width = size.width - 2 * p.side
        let lines = WidgetData.cellLines(Double(size.height), Double(look.f))
        guard width > 4, lines > 0 else { return p }
        p.pad = CGFloat(WidgetData.cellPad(Double(size.height), Double(look.f)))
        let hold = !narrow && !lesson.place.isEmpty && lines > 1 ? 1 : 0 // 강의실 몫의 줄
        let bold = UIFont.systemFont(ofSize: points, weight: .bold)
        let fits: (String) -> Bool = { measure($0, bold) <= width }
        p.name = WidgetText.rows(WidgetData.glueTail(lesson.name, fits), lines - hold, fits)
        guard !lesson.place.isEmpty, p.name.count < lines else { return p }
        // 강의실은 조금 모자라면 0.85배까지 줄이고, 그래도 안 들어가면 건물만
        let regular = UIFont.systemFont(ofSize: p.small * look.f)
        let choices = [lesson.place, WidgetData.buildings(lesson.place)]
        if let text = choices.first(where: { measure($0, regular) * 0.85 <= width }) {
            p.place = text
            p.small *= min(1, width / max(1, measure(text, regular)))
        } else {
            p.place = WidgetText.rows(lesson.place, 1, { measure($0, regular) <= width }).first ?? ""
        }
        return p
    }

    private func measure(_ text: String, _ font: UIFont) -> CGFloat {
        return (text as NSString).size(withAttributes: [.font: font]).width
    }
}

// MARK: 동선 지도

/// 보기 그림(Assets.xcassets 의 MapSample)이 든 묶음을 찾는 데만 쓴다: 위젯에서는 위젯 묶음, 시험에서는 시험 묶음
private final class MapArt {}

struct MapView: View {

    /// 보일 지도
    enum Picture {
        case image(UIImage)
        case sample // 위젯을 고르는 화면의 지어낸 그림
        case nothing // 그날 강의실도 출발 지점도 지도에 없다
        case missing // 아직 그리지 않았다
    }

    let data: WidgetData?
    let now: Moment
    let look: Look
    let picture: Picture

    var body: some View {
        let term = data?.termOn(now)
        let problem = WidgetText.problem(data, term, loose: WidgetText.noRoute)
        let next = problem == nil ? term.flatMap { WidgetData.next($0, now) } : nil
        VStack(spacing: 0) {
            if let t = term, let n = next {
                let day = t.on(n.day)
                let titles = WidgetText.mapTitles(t, n, now)
                let walk = WidgetData.dayWalk(day)
                Band(look: look, side: WidgetMaps.side, titles: titles, right: walk >= 0 ? WidgetText.walk(walk) : "")
                content(WidgetText.saidMap(titles[0], day))
            } else {
                Band(look: look, side: WidgetMaps.side, titles: [term?.label ?? "동선 지도"])
                Blank(look: look, message: problem ?? WidgetText.over, action: problem != nil && data != nil, route: true)
            }
        }
        .frame(width: look.size.width, height: look.size.height, alignment: .top)
    }

    @ViewBuilder
    private func content(_ said: String) -> some View {
        switch picture {
        case .image(let image):
            framed(Image(uiImage: image), said).overlay(alignment: .bottomTrailing) {
                source
            }
        case .sample:
            framed(Image(look.size.height > 250 ? "MapSampleLarge" : "MapSample", bundle: Bundle(for: MapArt.self)), said)
        case .nothing:
            Blank(look: look, message: WidgetText.noRoute, route: true)
        case .missing:
            Blank(look: look, message: WidgetText.noMap, route: true)
        }
    }

    private func framed(_ image: Image, _ said: String) -> some View {
        let width = look.size.width - 2 * WidgetMaps.side
        let height = look.size.height - look.band - WidgetMaps.gap - WidgetMaps.side
        return image
            .resizable()
            .fullColor()
            .scaledToFill()
            .frame(width: max(0, width), height: max(0, height))
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .accessibilityElement()
            .accessibilityLabel(said)
            .padding(.top, WidgetMaps.gap)
    }

    /// 지도 자료의 출처
    private var source: some View {
        Text(WidgetText.mapSource)
            .font(look.font(12))
            .foregroundStyle(look.ink.text2)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .padding(.horizontal, 6)
            .padding(.vertical, 1)
            .background(look.ink.card.opacity(0.9), in: UnevenRoundedRectangle(topLeadingRadius: 8, bottomTrailingRadius: 8, style: .continuous))
    }
}

extension Image {
    /// 홈 화면을 색조로 꾸며도 지도는 제 색으로 둔다(한 색으로 칠하면 길과 건물이 구별되지 않는다)
    @ViewBuilder
    func fullColor() -> some View {
        if #available(iOS 18.0, *) {
            self.widgetAccentedRenderingMode(.fullColor)
        } else {
            self
        }
    }
}
