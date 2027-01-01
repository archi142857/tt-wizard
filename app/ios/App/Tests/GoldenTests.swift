import XCTest

/// 안드로이드의 답과 견주기 — 백엔드 update207.
/// 위젯과 알림의 셈은 안드로이드 것을 옮긴 것이라 같은 자료와 같은 시각에 같은 답을 내야 한다.
/// Fixtures/golden.json 은 tests/ios_golden.py 가 안드로이드 코드를 돌려 만든다. 셈을 고치면 그 파일부터 다시 만든다.
final class GoldenTests: XCTestCase {

    func testSameAnswersAsAndroid() async throws {
        let cases = Golden.cases
        XCTAssertGreaterThan(cases.count, 60)
        for c in cases {
            let ask = c["ask"] as? [String] ?? []
            let got = try await answer(ask)
            if let found = difference(c["want"] ?? NSNull(), got, "답") { XCTFail("\(ask.joined(separator: " | ")): \(found)") }
        }
    }

    // MARK: 답

    private func answer(_ ask: [String]) async throws -> Any {
        switch ask.first ?? "" {
        case "at":
            return at(try data(ask[1]), Golden.moment(ask[2]))
        case "terms":
            return terms(try data(ask[1]), try number(ask[2]), try number(ask[3]), try number(ask[4]))
        case "rows":
            return rows(try data(ask[1]), try number(ask[2]), try number(ask[3]), try number(ask[4]))
        case "cell":
            let height = try number(ask[1]), font = try number(ask[2])
            return [Double(WidgetData.cellLines(height, font)), WidgetData.cellPad(height, font)]
        case "alerts":
            let list = ClassAlerts.upcoming(try data(ask[1]), Int(try number(ask[2])), Golden.moment(ask[3]), limit: Int(try number(ask[4])))
            return list.map { a -> [Any] in [seconds(a.at), seconds(a.depart), a.title, a.text, a.url] }
        case "watches":
            return BookNews.watches(try data(ask[1])).map { w -> [Any] in [w.sem, w.key, w.name, w.tt] }
        case "book":
            let watches = BookNews.watches(try data(ask[2]))
            let seen: String? = ask[3] == "null" ? nil : ask[3]
            let known: [String]? = ask[4] == "null" ? nil : ask[4].split(separator: ",").map { String($0) }
            guard let r = BookNews.check(Golden.json(ask[1]), watches, seen: seen, terms: known) else { return NSNull() }
            let notes = r.notes.map { n -> [Any] in [n.title, n.text, n.url] }
            return ["notes": notes, "seen": r.seen, "terms": r.terms] as [String: Any]
        case "changed":
            return [BookNews.titleOf("유전학", "강의실", ask[2])] + BookNews.changed(ask[1], ask[2])
        case "check":
            let last = ask[2].isEmpty ? Date(timeIntervalSince1970: 0) : Golden.moment(ask[2]).date
            return seconds(BookNews.nextCheck(Golden.moment(ask[1]), last: last, seenBefore: ask[3] == "1"))
        case "quiet":
            return BookNews.quiet(Golden.moment(ask[1]))
        case "glue":
            let limit = Int(try number(ask[2]))
            return WidgetData.glueTail(ask[1]) { $0.utf16.count <= limit }
        case "buildings":
            return [WidgetData.buildings(ask[1]), WidgetData.buildingPart(ask[1])]
        case "limit":
            return try await limited(ask[1], Golden.moment(ask[2]))
        case "login":
            return kept(LimitNews.watch(uid: ask[2], token: ask[3], key: ask[4], project: ask[5], old: try watch(ask[1])))
        default:
            XCTFail("모르는 물음 \(ask)")
            return NSNull()
        }
    }

    /// 그 시각에 위젯이 보일 것
    private func at(_ d: WidgetData, _ now: Moment) -> Any {
        let change = d.nextChange(now)
        let line = d.nextNowLine(now) ?? change
        let term = d.termOn(now)
        var out: [String: Any] = [:]
        out["theme"] = d.theme(now).rawValue
        out["change"] = seconds(change)
        out["tick"] = seconds(min(change, line))
        out["line"] = seconds(WidgetData.nowLineTime(now).date)
        out["now"] = WidgetData.nowLine(term, now, hours(term))
        guard let t = term else {
            out["sem"] = NSNull()
            return out
        }
        let today = t.on(now)
        out["sem"] = t.sem
        out["today"] = today.count
        out["rows"] = (1...5).map { fit -> [Int] in
            let rows = WidgetData.rowsToShow(today, now.minute, fit, withMore: fit)
            return [rows.lowerBound, rows.upperBound]
        }
        guard let n = WidgetData.next(t, now) else {
            out["next"] = NSNull()
            return out
        }
        var next: [String: Any] = [:]
        next["kind"] = n.kind.rawValue
        next["index"] = n.lesson.index
        next["name"] = n.lesson.name
        next["current"] = n.current?.index ?? -1
        next["day"] = n.day.ymd
        next["ahead"] = n.daysAhead
        out["next"] = next
        let h = WidgetData.hero(t, n)
        let hero: [Any] = [h.kind.rawValue, h.minute, h.walk, h.from, h.late]
        out["hero"] = hero
        return out
    }

    /// 빈 시간을 빼지 않은 시각
    private func hours(_ t: WidgetData.Term?) -> (Int, Int) {
        guard let t = t else { return (9, 18) }
        return WidgetData.hours(t, WidgetData.dayCount(t))
    }

    /// 학기마다 읽은 값과 요일마다의 셈
    private func terms(_ d: WidgetData, _ width: Double, _ height: Double, _ font: Double) -> Any {
        var out: [String: Any] = [:]
        out["colors"] = d.colors
        out["home"] = d.home
        out["scheme"] = d.scheme
        out["off"] = d.themeOff
        out["terms"] = d.terms.map { t -> [String: Any] in
            let wide = self.hours(t)
            let seen = WidgetData.shownHours(t, WidgetData.dayCount(t), height: height, font: font)
            let grid = WidgetData.WeekGrid(t, hours: seen, width: width, height: height, font: font)
            var one: [String: Any] = [:]
            one["sem"] = t.sem
            one["id"] = t.id
            one["label"] = t.label
            one["title"] = t.title
            one["dates"] = [t.from, t.to, t.start, t.end]
            one["skip"] = t.skip.sorted()
            one["untimed"] = t.untimed
            one["items"] = t.untimedItems.map { l -> [Any] in [l.name, l.cls, l.color, l.tree, l.key, WidgetData.itemUrl(t.sem, t.id, l.key)] }
            one["timed"] = t.timed
            one["shown"] = WidgetData.dayCount(t)
            one["hours"] = [wide.0, wide.1]
            one["seen"] = [seen.0, seen.1]
            one["days"] = (0..<7).map { self.day(d, t, $0, grid) }
            return one
        }
        return out
    }

    /// 학기마다 주간 격자 아래의 줄(update277): 보이는 수, 못 보인 수, 격자 높이, 줄 높이, 그림 높이, 격자에 보일 시각(update296), 줄마다 누르는 자리
    private func rows(_ d: WidgetData, _ room: Double, _ foot: Double, _ font: Double) -> Any {
        return d.terms.map { t -> [Any] in
            let r = WidgetData.WeekRows(t, room: room, foot: foot, font: font)
            let hits = (0..<r.shown).map { i -> [Double] in
                let area = r.hit(i)
                return [area.0, area.1]
            }
            return [r.shown, r.more, r.grid, r.row, r.full, [r.hours.0, r.hours.1], hits]
        }
    }

    private func day(_ d: WidgetData, _ t: WidgetData.Term, _ k: Int, _ grid: WidgetData.WeekGrid) -> [String: Any] {
        let list = t.days[k]
        let lanes = WidgetData.lanes(list)
        var out: [String: Any] = [:]
        out["lessons"] = list.map { l -> [Any] in
            [l.name, l.place, l.cls, l.start, l.end, l.color, l.tree, l.walk, l.fromHome, l.late, l.b, l.back, l.key, l.leave]
        }
        out["boxes"] = list.indices.map { i -> [Double] in
            let box = grid.box(k, list[i], lanes[i])
            return [Double(lanes[i].lane), Double(lanes[i].of), Double(box.minX), Double(box.minY), Double(box.maxX), Double(box.maxY)]
        }
        out["legs"] = WidgetData.legs(list, d.home).map { "\($0.from)>\($0.to):\($0.num)" }
        out["walk"] = WidgetData.dayWalk(list)
        out["urls"] = list.map { WidgetData.itemUrl(t.sem, t.id, $0.key) }
        out["before"] = list.map { l -> Any in
            guard let before = WidgetData.placedBefore(list, l) else { return NSNull() }
            return WidgetData.buildingPart(before.place)
        }
        out["open"] = WidgetData.openUrl(t.sem, k)
        return out
    }

    /// 지어 둔 답을 차례대로 주는 서버. 답이 모자라면 네트워크가 끊긴 것으로 본다
    private final class Server {
        var asked: [[String]] = []
        private let replies: [[String: Any]]

        init(_ replies: [[String: Any]]) {
            self.replies = replies
        }

        func ask(_ url: String, _ bearer: String?, _ form: String?) async throws -> LimitNews.Reply {
            let turn = asked.count
            asked.append([url, bearer ?? "", form ?? ""])
            guard turn < replies.count, let status = replies[turn]["status"] as? Int, let body = replies[turn]["body"] as? String else { throw URLError(.notConnectedToInternet) }
            return LimitNews.Reply(status: status, body: body)
        }
    }

    /// 맡은 계정으로 본인의 제한을 묻는 일: 물은 것, 적어 둘 것, 알릴 것
    private func limited(_ name: String, _ now: Moment) async throws -> Any {
        let w = try watch(name)
        let server = Server(try limits(name)["replies"] as? [[String: Any]] ?? [])
        let result = await LimitNews.look(w, now, server.ask)
        var out: [String: Any] = [:]
        out["due"] = LimitNews.due(w, now)
        out["asked"] = server.asked
        out["known"] = result != nil
        out["keep"] = kept(result?.keep)
        out["note"] = NSNull()
        if let n = result?.note { out["note"] = [n.title, n.text] }
        return out
    }

    private func limits(_ name: String) throws -> [String: Any] {
        let all = try JSONSerialization.jsonObject(with: Data(Golden.json("limits").utf8)) as? [String: Any]
        return try XCTUnwrap(all?[name] as? [String: Any], name)
    }

    private func watch(_ name: String) throws -> LimitNews.Watch {
        let one = try XCTUnwrap(try limits(name)["watch"], name)
        return try JSONDecoder().decode(LimitNews.Watch.self, from: JSONSerialization.data(withJSONObject: one))
    }

    private func kept(_ w: LimitNews.Watch?) -> Any {
        guard let w = w else { return NSNull() }
        let row: [Any] = [w.uid, w.token, w.seen, w.last, w.told]
        return row
    }

    // MARK: 견주기

    private func data(_ name: String) throws -> WidgetData {
        return try XCTUnwrap(WidgetData.parse(Golden.json(name)), name)
    }

    private func number(_ text: String) throws -> Double {
        return try XCTUnwrap(Double(text), text)
    }

    private func seconds(_ date: Date) -> Int {
        return Int(date.timeIntervalSince1970)
    }

    /// 처음 다른 곳(같으면 nil). 수는 0.02 안이면 같다고 본다(안드로이드는 자리를 float 로 센다)
    private func difference(_ want: Any, _ got: Any, _ place: String) -> String? {
        if let a = want as? [String: Any] {
            guard let b = got as? [String: Any] else { return "\(place) \(want) ≠ \(got)" }
            for key in Set(a.keys).union(b.keys).sorted() {
                guard let x = a[key], let y = b[key] else { return "\(place).\(key) 가 한쪽에만 있다" }
                if let found = difference(x, y, "\(place).\(key)") { return found }
            }
            return nil
        }
        if let a = want as? [Any] {
            guard let b = got as? [Any], a.count == b.count else { return "\(place) \(want) ≠ \(got)" }
            for i in a.indices {
                if let found = difference(a[i], b[i], "\(place)[\(i)]") { return found }
            }
            return nil
        }
        if want is NSNull && got is NSNull { return nil }
        if let a = want as? String, let b = got as? String, a == b { return nil }
        if let a = want as? NSNumber, let b = got as? NSNumber, abs(a.doubleValue - b.doubleValue) <= 0.02 { return nil }
        return "\(place) \(want) ≠ \(got)"
    }
}

/// Fixtures/golden.json: 지어낸 자료(data)와 물음마다의 안드로이드의 답(cases)
enum Golden {

    private static let doc: [String: Any] = {
        guard let file = Bundle(for: GoldenTests.self).url(forResource: "golden", withExtension: "json"), let data = try? Data(contentsOf: file) else { return [:] }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
    }()

    static var cases: [[String: Any]] {
        return doc["cases"] as? [[String: Any]] ?? []
    }

    /// 그 이름의 자료를 JSON 글로
    static func json(_ name: String) -> String {
        let all = doc["data"] as? [String: Any] ?? [:]
        guard let one = all[name], let data = try? JSONSerialization.data(withJSONObject: one, options: [.sortedKeys]) else { return "" }
        return String(decoding: data, as: UTF8.self)
    }

    /// 안드로이드의 답은 한국 시간대의 기기로 낸 것이다
    static let seoul: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "Asia/Seoul") ?? TimeZone.current
        return c
    }()

    /// '2026-10-30 10:00' 이나 '2026-10-30 10:00:30'
    static func moment(_ text: String) -> Moment {
        let n = text.split(whereSeparator: { "- :".contains($0) }).compactMap { Int($0) }
        guard n.count >= 5 else { return Moment(Date(timeIntervalSince1970: 0), seoul) }
        let parts = DateComponents(year: n[0], month: n[1], day: n[2], hour: n[3], minute: n[4], second: n.count > 5 ? n[5] : 0)
        return Moment(seoul.date(from: parts) ?? Date(timeIntervalSince1970: 0), seoul)
    }
}
