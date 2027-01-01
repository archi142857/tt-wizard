import CoreGraphics
import XCTest

/// 아이폰 위젯에만 있는 것 — 백엔드 update207: 언제 다시 그릴지(WidgetTimeline), 미리 그려 둘 지도(WidgetMaps), 앱과 위젯이 나눠 쓰는 폴더(WidgetStore), 글(WidgetText).
/// 안드로이드와 같은 셈은 GoldenTests 가 본다.
final class WidgetTests: XCTestCase {

    private func fall() throws -> WidgetData {
        return try XCTUnwrap(WidgetData.parse(Golden.json("fall")))
    }

    // MARK: 언제 다시 그릴지

    /// 그때 다음 수업·오늘 수업 위젯에 보여야 하는 글
    private func words(_ d: WidgetData, _ now: Moment) -> String {
        guard let t = d.termOn(now) else { return "\(d.theme(now)) 학기 없음" }
        let today = t.on(now.startOfDay)
        let states = today.map { $0.end <= now.minute ? "끝" : $0.start <= now.minute ? "지금" : "앞" }.joined()
        var out = "\(d.theme(now)) \(t.sem) \(WidgetText.today(now)) \(states)"
        if let n = WidgetData.next(t, now) {
            let hero = WidgetText.hero(WidgetData.hero(t, n))
            out += " \(WidgetText.captions(t, n, now)[0]) \(n.lesson.name) \(hero.before)\(hero.number)\(hero.after) \(hero.small) \(hero.late)"
        }
        return out
    }

    private func checkOrder(_ plan: WidgetTimeline.Plan, _ now: Moment, _ limit: Int) {
        XCTAssertEqual(plan.dates.first, now.date)
        XCTAssertLessThanOrEqual(plan.dates.count, limit)
        for (a, b) in zip(plan.dates, plan.dates.dropFirst()) { XCTAssertLessThan(a, b) }
        if let last = plan.dates.last, let reload = plan.reload { XCTAssertLessThan(last, reload) }
    }

    /// from 부터 to 앞까지 1분마다(사흘이 넘게 비면 그 뒤는 여섯 시간마다) 본다. body 가 거짓이면 그만둔다
    private func everyMinute(_ from: Moment, until to: Date, _ body: (Moment) -> Bool) {
        var at = from
        var count = 0
        while at.date < to && body(at) {
            count += 1
            at = at.adding(minutes: count < 3 * 1440 ? 1 : 360)
        }
    }

    /// 서머타임이 바뀌는 날에도 시계가 그 시각을 가리킬 때다. 한국에는 없지만, 어긋나면 위젯은 같은 때를 되풀이해 넘기고 알림은 한 시간 이르거나 늦다
    func testClockOnDaylightSavingDays() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = try XCTUnwrap(TimeZone(identifier: "America/New_York"))
        var lesson = WidgetData.Lesson() // 10:30 수업, 걷기 12분: 10:18 에 나서고 10분 앞에 알린다
        lesson.start = 630
        lesson.end = 705
        lesson.walk = 12
        var term = WidgetData.Term()
        term.start = 20260901
        term.end = 20270630
        term.days = Array(repeating: [lesson], count: 7)
        var d = WidgetData()
        d.terms = [term]
        for (year, month, day) in [(2026, 11, 1), (2027, 3, 14), (2027, 3, 15)] {
            let start = try XCTUnwrap(calendar.date(from: DateComponents(year: year, month: month, day: day, hour: 0, minute: 30)))
            let now = Moment(start, calendar)
            let ten = now.next(clock: 600), end = ten.next(clock: 1440)
            XCTAssertEqual([ten.ymd, ten.minute], [now.ymd, 600])
            XCTAssertEqual([end.ymd, end.minute], [now.adding(days: 1).ymd, 0])
            XCTAssertLessThan(now.date, ten.date)
            let alert = try XCTUnwrap(ClassAlerts.onDay(d, 10, now).first)
            XCTAssertEqual([Moment(alert.at, calendar).minute, Moment(alert.depart, calendar).minute], [608, 618])
        }
    }

    /// 넘긴 그림과 다음 그림 사이에 보일 것이 바뀌지 않는다
    func testNothingChangesBetweenEntries() throws {
        let d = try fall()
        for start in ["2026-08-30 20:00", "2026-09-07 08:00", "2026-09-23 17:00", "2026-11-30 21:10", "2026-12-14 13:00", "2027-01-27 10:00"] {
            let now = Golden.moment(start)
            let plan = WidgetTimeline.changes(d, now, limit: 12)
            checkOrder(plan, now, 12)
            let reload = try XCTUnwrap(plan.reload)
            let ends = Array(plan.dates.dropFirst()) + [reload]
            for (from, to) in zip(plan.dates, ends) {
                let entry = Moment(from, now.calendar)
                let shown = words(d, entry)
                everyMinute(entry, until: to) { at in
                    let right = words(d, at)
                    XCTAssertEqual(right, shown, "\(at.ymd) \(WidgetData.hm(at.minute))")
                    return right == shown
                }
            }
        }
    }

    /// 주간 시간표의 지금 줄은 늘 5분 안으로 맞고, 안 보일 때는 없다
    func testNowLineStaysClose() throws {
        let d = try fall()
        let now = Golden.moment("2026-09-07 07:00")
        let term = try XCTUnwrap(d.termOn(now))
        let hours = WidgetData.hours(term, WidgetData.dayCount(term))
        let plan = WidgetTimeline.week(d, now, limit: 120)
        checkOrder(plan, now, 120)
        let reload = try XCTUnwrap(plan.reload)
        let ends = Array(plan.dates.dropFirst()) + [reload]
        for (from, to) in zip(plan.dates, ends) {
            let entry = Moment(from, now.calendar)
            let drawn = WidgetData.nowLine(d.termOn(entry), WidgetData.nowLineTime(entry), hours)
            everyMinute(entry, until: to) { at in
                let right = WidgetData.nowLine(d.termOn(at), at, hours)
                let close = (right < 0) == (drawn < 0) && abs(right - drawn) <= 5
                XCTAssertTrue(close, "\(at.ymd) \(WidgetData.hm(at.minute)): 줄이 \(drawn) 에 있는데 \(right) 여야 한다")
                return close
            }
        }
    }

    /// 동선 지도는 보일 날이나 머리 글이 바뀔 때만 새로 넘기고, 한 번에 그림 두 가지까지만 쓴다
    func testMapEntriesAreFew() throws {
        let d = try fall()
        for start in ["2026-08-30 20:00", "2026-09-07 08:00", "2026-10-30 10:00", "2026-11-30 21:10", "2026-12-14 13:00", "2027-02-10 09:00"] {
            let now = Golden.moment(start)
            let plan = WidgetTimeline.map(d, now)
            checkOrder(plan, now, 12)
            let reload = try XCTUnwrap(plan.reload)
            let ends = Array(plan.dates.dropFirst()) + [reload]
            var pictures: Set<String> = []
            for (from, to) in zip(plan.dates, ends) {
                let entry = Moment(from, now.calendar)
                let shown = mapWords(d, entry)
                pictures.insert(shown.picture)
                everyMinute(entry, until: to) { at in
                    let right = mapWords(d, at)
                    let same = right.title == shown.title && right.picture == shown.picture
                    XCTAssertTrue(same, "\(at.ymd) \(WidgetData.hm(at.minute)): \(shown) 가 남았는데 \(right) 여야 한다")
                    return same
                }
            }
            XCTAssertLessThanOrEqual(pictures.count, 2, start)
        }
    }

    private func mapWords(_ d: WidgetData, _ now: Moment) -> (title: String, picture: String) {
        guard let t = d.termOn(now), let n = WidgetData.next(t, now) else { return ("없음", "없음") }
        return (WidgetText.mapTitles(t, n, now)[0], "\(d.theme(now)) \(WidgetData.dayKey(t.on(n.day), d.home))")
    }

    /// 자료가 없으면 앱이 넘길 때까지 다시 묻지 않는다
    func testNoDataNeverReloads() {
        let now = Golden.moment("2026-10-30 10:00")
        for plan in [WidgetTimeline.changes(nil, now), WidgetTimeline.week(nil, now), WidgetTimeline.map(nil, now)] {
            XCTAssertEqual(plan, WidgetTimeline.Plan(dates: [now.date], reload: nil))
        }
    }

    // MARK: 미리 그려 둘 지도

    private let screen = CGSize(width: 393, height: 852)

    func testMapPicturesAreReadyForEveryDay() throws {
        let d = try fall()
        for start in ["2026-08-25 09:00", "2026-09-07 08:00", "2026-10-30 14:15", "2026-11-25 10:00", "2026-12-12 15:00"] {
            let now = Golden.moment(start)
            let jobs = WidgetMaps.wanted(d, now, screen: screen, scale: 3, placed: [.medium, .large])
            XCTAssertEqual(Set(jobs.map { $0.id }).count, jobs.count)
            let heads = Set(jobs.map { $0.id.split(separator: "-").dropLast().joined(separator: "-") + "-" }) // 크기를 뺀 이름
            let last = now.startOfDay.adding(days: WidgetMaps.horizonDays).ymd
            for hour in 0..<(WidgetMaps.horizonDays * 24) {
                let at = now.adding(minutes: hour * 60)
                guard let t = d.termOn(at), let n = WidgetData.next(t, at), n.day.ymd <= last || hour == 0 else { continue }
                let key = WidgetData.dayKey(t.on(n.day), d.home)
                for family in WidgetMaps.Family.allCases {
                    // 하루보다 먼 날을 미리 보이는 동안 테마가 바뀌면(11월 30일에 12월 3일) 다른 색으로 보여도 된다
                    let exact = n.daysAhead <= 1 || hour == 0
                    let inks = exact ? WidgetMaps.inks(d.theme(at)) : WidgetMaps.Ink.allCases
                    let found = inks.filter { heads.contains(WidgetMaps.prefix(family, $0, key)) }
                    XCTAssertTrue(exact ? found.count == inks.count : !found.isEmpty, "\(start) + \(hour)시간, \(n.day.ymd)")
                }
            }
        }
    }

    func testMapJobs() throws {
        let d = try fall()
        let now = Golden.moment("2026-10-30 10:00")
        let none = WidgetMaps.wanted(d, now, screen: screen, scale: 3, placed: [])
        XCTAssertEqual(none.count, 8) // 다음 수업 날 둘, 크기 둘, 색 둘
        let medium = WidgetMaps.wanted(d, now, screen: screen, scale: 3, placed: [.medium])
        XCTAssertTrue(medium.first?.id.hasPrefix("medium-light-") == true)
        let firstLarge = medium.firstIndex { $0.id.hasPrefix("large-") } ?? -1
        XCTAssertEqual(firstLarge, medium.count - 4) // 놓은 크기를 먼저 다 그린다
        for job in medium {
            XCTAssertTrue(WidgetMaps.valid(job.id), job.id)
            XCTAssertLessThanOrEqual(job.w * job.h * job.scale * job.scale, WidgetMaps.maxPixels)
            XCTAssertGreaterThan(job.scale, 1.5)
            XCTAssertEqual(job.home, "gate")
        }
        XCTAssertEqual(medium.first?.stops, ["26", "1"]) // 오늘(금)
        XCTAssertEqual(medium.first?.w, 314)
        XCTAssertEqual(medium.first?.h, 112)
    }

    func testMapSizesAndNames() {
        for family in WidgetMaps.Family.allCases {
            for s in [CGSize(width: 320, height: 568), CGSize(width: 402, height: 874), CGSize(width: 440, height: 956), CGSize(width: 852, height: 393), CGSize(width: 100, height: 100)] {
                let area = WidgetMaps.area(WidgetMaps.size(family, screen: s))
                XCTAssertGreaterThan(area.width, 200)
                XCTAssertGreaterThan(area.height, 90)
            }
        }
        XCTAssertEqual(WidgetMaps.size(.large, screen: CGSize(width: 440, height: 956)), CGSize(width: 364, height: 382))
        XCTAssertEqual(WidgetMaps.size(.medium, screen: CGSize(width: 852, height: 393)), CGSize(width: 338, height: 158)) // 눕힌 화면도 같은 크기
        XCTAssertEqual(WidgetMaps.hash(""), "cbf29ce484222325")
        XCTAssertEqual(WidgetMaps.hash("a"), "af63dc4c8601ec8c")
        for bad in ["", "../data", "medium-light-0123456789abcdef-10x", "small-light-0123456789abcdef-100x100", "medium-light-0123456789abcdef-100x100\n", "medium-light-0123456789ABCDEF-100x100"] {
            XCTAssertFalse(WidgetMaps.valid(bad), bad)
        }
        XCTAssertTrue(WidgetMaps.valid("medium-light-0123456789abcdef-100x100"))
    }

    // MARK: 나눠 쓰는 폴더

    func testStore() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("ttw-\(UUID().uuidString)", isDirectory: true)
        defer { try? FileManager.default.removeItem(at: folder) }
        let store = WidgetStore(folder: folder)
        XCTAssertNil(store.read())
        let json = Golden.json("fall")
        XCTAssertTrue(try store.write(json))
        XCTAssertFalse(try store.write(json)) // 같은 자료면 위젯을 다시 그리지 않는다
        XCTAssertEqual(store.read()?.terms.count, 2)

        let key = "gate>26,1"
        let area = CGSize(width: 314, height: 112)
        let light = WidgetMaps.id(.medium, .light, key, area), dark = WidgetMaps.id(.medium, .dark, key, area)
        XCTAssertEqual(store.map(.medium, .light, key), .missing)
        try store.openMaps(build: "1.0.2 101")
        XCTAssertFalse(store.takeNewMaps())
        try store.putMap(light, Data([1, 2, 3]))
        XCTAssertTrue(store.takeNewMaps())
        XCTAssertFalse(store.takeNewMaps()) // 한 번만 다시 그린다
        XCTAssertEqual(store.mapIds(), [light])
        guard case .picture(let file) = store.map(.medium, .light, key) else { return XCTFail("그림이 없다") }
        XCTAssertEqual(try Data(contentsOf: file), Data([1, 2, 3]))
        guard case .picture = store.map(.medium, .dark, key) else { return XCTFail("다른 색이라도 보여야 한다") }
        XCTAssertEqual(store.map(.large, .light, key), .missing)
        XCTAssertEqual(store.map(.medium, .light, "gate>26"), .missing)
        try store.putMap(dark, Data()) // 빈 그림: 지도에 없는 건물뿐이다
        XCTAssertEqual(store.map(.medium, .dark, key), .nothing)

        try store.openMaps(build: "1.0.2 101") // 같은 판이면 그대로
        XCTAssertEqual(store.mapIds(), [dark, light])
        store.keepMaps([dark])
        XCTAssertEqual(store.mapIds(), [dark])
        try store.openMaps(build: "1.0.2 102") // 판이 바뀌면 다시 그린다
        XCTAssertEqual(store.mapIds(), [])
        XCTAssertEqual(store.read()?.terms.count, 2) // 시간표는 그대로
    }

    // MARK: 글

    func testWords() throws {
        let d = try fall()
        func shown(_ text: String) throws -> (captions: [String], titles: [String], hero: WidgetText.Hero) {
            let now = Golden.moment(text)
            let t = try XCTUnwrap(d.termOn(now)), n = try XCTUnwrap(WidgetData.next(t, now))
            return (WidgetText.captions(t, n, now), WidgetText.mapTitles(t, n, now), WidgetText.hero(WidgetData.hero(t, n)))
        }
        let before = try shown("2026-10-30 10:00")
        XCTAssertEqual(before.captions, ["다음 수업"])
        XCTAssertEqual(before.titles, ["오늘 10월 30일 (금)"])
        XCTAssertEqual(before.hero, WidgetText.Hero(number: "10:18", after: " 출발", small: "걷기 12분"))
        XCTAssertEqual(try shown("2026-10-30 12:00").hero, WidgetText.Hero(before: "걷기 ", number: "8", after: "분", small: "26동에서"))
        XCTAssertEqual(try shown("2026-09-07 11:10").hero, WidgetText.Hero(before: "걷기 ", number: "16", after: "분", small: "26동에서", late: "11분 지각"))
        let last = try shown("2026-10-30 13:30")
        XCTAssertEqual(last.captions, ["지금 수업"])
        XCTAssertEqual(last.hero, WidgetText.Hero(number: "14:15", after: " 끝", small: "오늘 마지막 수업"))
        let over = try shown("2026-10-30 14:15")
        XCTAssertEqual(over.captions, ["내일"])
        XCTAssertEqual(over.titles, ["내일 10월 31일 (토)"])
        XCTAssertEqual(try shown("2026-09-24 10:00").titles, ["9월 26일 (토)"])
        let early = try shown("2026-08-20 09:00")
        XCTAssertEqual(early.captions, ["첫 수업 9월 1일 (화)", "첫 수업 9월 1일", "9월 1일"])
        XCTAssertEqual(early.titles, ["첫 수업 날 9월 1일 (화)", "첫 수업 날 9월 1일", "9월 1일"])
        XCTAssertEqual(early.hero, WidgetText.Hero(number: "09:00", after: " 시작"))

        let holiday = Golden.moment("2026-09-24 10:00")
        let t = try XCTUnwrap(d.termOn(holiday))
        XCTAssertEqual(WidgetText.noClass(t, holiday), "오늘은 수업이 없어요")
        XCTAssertEqual(WidgetText.nextLine(WidgetData.next(t, holiday)), "다음 수업 토요일 10:00 현장 조사")
        XCTAssertEqual(WidgetText.noClass(t, Golden.moment("2026-08-31 10:00")), "아직 개강 전이에요")
        XCTAssertEqual(WidgetText.noClass(t, Golden.moment("2026-12-16 10:00")), "이번 학기 수업이 끝났어요")
        let friday = t.days[4]
        XCTAssertEqual(Set(WidgetText.rowLines(t.days[1][0]).map { $0.text }), [""]) // 강의실 미정
        XCTAssertEqual(WidgetText.said(friday[0]), "10:30 생명과학 1 26동 104호")
        // 위젯이 좁아 안 보이는 것도 읽는다(update243)
        XCTAssertEqual(WidgetText.saidRow(friday[0], late: "", current: false), "생명과학 1, 26동 104호, 10:18 출발, 걷기 12분, 10:30~11:45")
        XCTAssertEqual(WidgetText.saidRow(friday[1], late: "5분 지각", current: true), "대학 글쓰기 1, 5분 지각, 1동 303호, 걷기 8분, 13:00~14:15, 지금")
        XCTAssertEqual(WidgetText.saidNext(friday[0], before.hero), "생명과학 1, 10:30~11:45, 26동 104호, 10:18 출발, 걷기 12분")
        XCTAssertEqual(WidgetText.saidMap("오늘", friday), "오늘 동선 지도. 1 생명과학 1 26동 104호, 2 대학 글쓰기 1 1동 303호")

        XCTAssertEqual(WidgetText.problem(nil, nil), WidgetText.noData)
        XCTAssertEqual(WidgetText.problem(d, nil), WidgetText.noTerm)
        XCTAssertEqual(WidgetText.problem(d, WidgetData.Term()), WidgetText.empty)
        XCTAssertNil(WidgetText.problem(d, t))
    }

    /// 시간이 정해지지 않은 강의만 있을 때(update277): 전에는 위젯 넷이 모두 '대표 시간표에 수업이 없어요'라고 했다
    func testUntimedWords() throws {
        let d = try XCTUnwrap(WidgetData.parse(Golden.json("loose")))
        let mixed = d.terms[0], only = d.terms[1], old = d.terms[2] // old 는 앱을 업데이트하고 아직 안 연 폰의 자료: 그 수만 있다
        XCTAssertNil(WidgetText.problem(d, mixed))
        for t in [only, old] {
            XCTAssertEqual(WidgetText.problem(d, t), "시간이 정해진 수업이 없어요")
            XCTAssertEqual(WidgetText.problem(d, t, loose: WidgetText.noRoute), "강의실이 정해진 수업이 없어요")
        }
        XCTAssertNil(WidgetText.weekProblem(d, mixed))
        XCTAssertNil(WidgetText.weekProblem(d, only)) // 빈 격자와 그 아래의 줄
        XCTAssertEqual(WidgetText.weekProblem(d, old), WidgetText.noData)
        XCTAssertEqual(WidgetText.weekProblem(d, WidgetData.Term()), WidgetText.empty)
        XCTAssertEqual(WidgetText.weekProblem(d, nil), WidgetText.noTerm)
        XCTAssertEqual(WidgetText.weekProblem(nil, nil), WidgetText.noData)
        XCTAssertEqual(WidgetText.saidUntimed("사회봉사 1", rest: 0), "시간 미정 사회봉사 1")
        XCTAssertEqual(WidgetText.saidUntimed("피아노실기", rest: 2), "시간 미정 피아노실기, 외 2개")
    }

    /// 다음 수업과 오늘 수업의 강의실 한 줄: 0.85배까지 줄여 보고, 그래도 넘치면 건물만(update239)
    func testPlaces() {
        let full = "2동 104-1호, 3동 107호"
        let short = "2동, 3동"
        let two = WidgetText.places(full)
        XCTAssertEqual(two.map { $0.text }, [full, full, full, full, short, short, short, short, full])
        XCTAssertEqual(two.map { $0.scale }, [1, 0.95, 0.9, 0.85, 1, 0.95, 0.9, 0.85, 1])
        XCTAssertEqual(WidgetText.places("26동 104호")[4], WidgetText.Place(text: "26동", scale: 1))
    }

    /// 오늘 수업의 행: 강의실을 건물만 쓴 뒤에도 남은 자리에 드는 '걷기 12분' 을 붙인다(update245, 안드로이드와 같게)
    func testRowLines() throws {
        let t = try XCTUnwrap(try fall().termOn(Golden.moment("2026-10-30 10:00")))
        let g = WidgetText.gap
        let first = WidgetText.rowLines(t.days[4][0]) // 그날 첫 수업
        XCTAssertEqual(first.map { $0.text }, [
            "26동 104호\(g)10:18 출발\(g)걷기 12분", "26동 104호\(g)10:18 출발", "26동 104호", "26동 104호", "26동 104호", "26동 104호",
            "26동\(g)10:18 출발\(g)걷기 12분", "26동\(g)10:18 출발", "26동", "26동", "26동", "26동",
            "26동 104호\(g)10:18 출발\(g)걷기 12분", "26동 104호\(g)10:18 출발", "26동 104호"
        ])
        XCTAssertEqual(first.map { $0.scale }, [1, 1, 1, 0.95, 0.9, 0.85, 1, 1, 1, 0.95, 0.9, 0.85, 1, 1, 1])
        XCTAssertEqual(WidgetText.rowLines(t.days[4][1]).prefix(6).map { $0.text }, ["1동 303호\(g)걷기 8분", "1동 303호", "1동 303호", "1동 303호", "1동 303호", "1동\(g)걷기 8분"])
    }

    /// 다음 수업의 시각과 강의실 한 줄(update245, 디자인 244판): 끝 시각이 있는 것은 제 크기로만, 나머지는 0.85배까지. 강의실이 안 들면 건물로 같은 차례
    func testTimePlaces() {
        var l = WidgetData.Lesson()
        l.start = 660
        l.end = 710
        l.place = "25동 101-1호"
        let all = WidgetText.timePlaces(l)
        func times(_ text: String, _ count: Int) -> [String] { Array(repeating: text, count: count) }
        let rooms: [String] = ["11:00~11:50 25동 101-1호"] + times("11:00 25동 101-1호", 4) + times("25동 101-1호", 4)
        let buildings: [String] = ["11:00~11:50 25동"] + times("11:00 25동", 4) + times("25동", 4)
        XCTAssertEqual(all.map { $0.text }, rooms + buildings + ["25동 101-1호"])
        XCTAssertEqual(all.map { $0.scale }, [1, 1, 0.95, 0.9, 0.85, 1, 0.95, 0.9, 0.85, 1, 1, 0.95, 0.9, 0.85, 1, 0.95, 0.9, 0.85, 1])
    }

    /// 위젯을 고르는 화면의 보기
    func testSample() throws {
        let d = try XCTUnwrap(WidgetSample.data)
        let now = WidgetSample.now
        XCTAssertEqual(now.ymd, 20261030)
        XCTAssertEqual(now.minute, 600)
        let t = try XCTUnwrap(d.termOn(now)), n = try XCTUnwrap(WidgetData.next(t, now))
        XCTAssertEqual(n.lesson.name, "생명과학 1")
        XCTAssertEqual(WidgetText.hero(WidgetData.hero(t, n)).number, "10:18")
        XCTAssertEqual(WidgetData.dayWalk(t.on(now)), 31)
        XCTAssertEqual(t.days.map { $0.count }, [2, 1, 2, 1, 2, 0, 0])
    }

    /// 다 안 들어가면 '외 n개' 줄과 같이 들어가는 행 수만큼 보인다
    func testRowsWithMoreLine() {
        let day = (0..<5).map { i -> WidgetData.Lesson in
            var l = WidgetData.Lesson()
            l.start = 540 + 60 * i
            l.end = l.start + 50
            l.index = i
            return l
        }
        XCTAssertEqual(WidgetData.rowsToShow(day, 500, 3, withMore: 3), 0..<3)
        XCTAssertEqual(WidgetData.rowsToShow(day, 500, 3, withMore: 2), 0..<2)
        XCTAssertEqual(WidgetData.rowsToShow(day, 500, 1, withMore: 1), 0..<1)
        XCTAssertEqual(WidgetData.rowsToShow(day, 700, 3, withMore: 3), 2..<5) // 남은 셋이 다 들어간다
        XCTAssertEqual(WidgetData.rowsToShow(day, 2000, 3, withMore: 3), 2..<5) // 다 끝난 날은 끝의 것들
        XCTAssertEqual(WidgetData.rowsToShow([], 500, 3, withMore: 2), 0..<0)
    }

    /// 주간 시간표의 칸: 줄에 드는 낱말은 통째로, 긴 낱말만 글자 사이에서. 넘치면 …, 두 글자도 안 남으면 … 없이
    func testCellRows() {
        func rows(_ text: String, _ count: Int, _ width: Int) -> [String] {
            return WidgetText.rows(text, count) { $0.count <= width }
        }
        XCTAssertEqual(rows("생명과학 1", 1, 6), ["생명과학 1"])
        XCTAssertEqual(rows("대학 글쓰기\u{00A0}1", 2, 5), ["대학", "글쓰기\u{00A0}1"])
        XCTAssertEqual(rows("과학과 기술 글쓰기", 2, 6), ["과학과 기술", "글쓰기"])
        XCTAssertEqual(rows("대학 글쓰기 1", 1, 5), ["대학 글…"])
        XCTAssertEqual(rows("인공지능을 위한 선형대수학", 2, 5), ["인공지능을", "위한 선…"])
        XCTAssertEqual(rows("생물학실험", 3, 2), ["생물", "학실", "험"])
        XCTAssertEqual(rows("생명과학 1", 2, 2), ["생명", "과학"])
        XCTAssertEqual(rows("생명과학 1", 4, 2), ["생명", "과학", "1"])
        XCTAssertEqual(rows("세포생물학 II", 1, 1), ["세"])
        XCTAssertEqual(rows("세포생물학 II", 3, 2), ["세포", "생물", "학"])
        XCTAssertEqual(rows("물학 II", 1, 4), ["물학…"])
        XCTAssertEqual(rows("학 II", 1, 3), ["학"]) // '학 I' 이 아니다
        XCTAssertEqual(rows("법 과학", 2, 0), ["법", "과"]) // 한 글자도 안 들어가는 칸에서도 끝난다
        XCTAssertEqual(rows("", 2, 5), [])
    }

    // MARK: 알림

    /// 예약할 수 있는 것은 64개까지라 앞에서부터 56개. 이름이 다 다르고 지금 뒤의 것만
    func testAlertsFitTheLimit() throws {
        let d = try fall()
        let now = Golden.moment("2026-09-07 10:10")
        let list = ClassAlerts.upcoming(d, 10, now)
        XCTAssertEqual(list.count, ClassAlerts.maxPending)
        XCTAssertEqual(Set(list.map { $0.id }).count, list.count)
        XCTAssertEqual(list.map { $0.at }, list.map { $0.at }.sorted())
        XCTAssertTrue(list.allSatisfy { $0.at > now.date })
        XCTAssertFalse(list.contains { $0.title.contains("생명과학 1") && $0.id.contains(":20260907:") }) // 10:08 에 알릴 것은 지났다
        XCTAssertEqual(ClassAlerts.lead(7), 10)
        XCTAssertEqual(ClassAlerts.lead(0), 0)
    }
}
