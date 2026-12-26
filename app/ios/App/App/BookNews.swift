import Foundation

/// 편람 알림 — 백엔드 update207. 안드로이드 BookNews.java 와 같은 규칙이다: 웹 자료 data/notify.json 에서 새 학기 수강편람과 담은 과목의 시간·강의실 바뀜을 고른다.
/// 자료의 꼴과 규칙은 그 파일 머리와 docs/app.md '폰 알림'. 화면 코드와 알림 코드를 쓰지 않는다(Tests/GoldenTests.swift 가 안드로이드 판과 견준다).
enum BookNews {

    /// 편람을 받아 보는 때(시스템에 이때부터 깨워 달라고 한다. 실제로 깨는 때는 시스템이 정한다): 아침 8시·저녁 6시 반. 밤 10시~아침 8시에는 받지도 알리지도 않는다
    static let slots = [(8, 0), (18, 30)]
    static let quietFrom = 22
    static let quietTo = 8

    static func quiet(_ now: Moment) -> Bool {
        let h = now.minute / 60
        return h >= quietFrom || h < quietTo
    }

    /// 다음에 받아 볼 때: 처음 본 적이 없으면 곧(실패하면 30분 뒤), 아니면 다음 8시·18시 반(마지막으로 본 뒤 3시간 넘어)
    static func nextCheck(_ now: Moment, last: Date, seenBefore: Bool) -> Date {
        if !seenBefore { return max(now.date.addingTimeInterval(60), last.addingTimeInterval(30 * 60)) }
        for d in 0..<3 {
            let day = now.startOfDay.adding(days: d)
            for slot in slots {
                let at = day.adding(minutes: slot.0 * 60 + slot.1).date
                if at > now.date.addingTimeInterval(60) && at >= last.addingTimeInterval(3 * 3600) { return at }
            }
        }
        return now.date.addingTimeInterval(12 * 3600)
    }

    /// 지켜볼 과목: 대표 시간표가 있는 학기의 항목
    struct Watch: Equatable {
        var sem: String
        var key: String // '교과목번호-강좌번호'
        var name: String
        var tt: String // 대표 시간표 id(누르면 여는 주소)
    }

    struct Note: Equatable {
        var id: String
        var title: String
        var text: String // 없으면 ""
        var url: String
    }

    struct Result {
        var notes: [Note]
        var seen: String // 다음에 견줄 마지막 바뀜 id(없으면 "")
        var terms: [String] // 본 학기들
    }

    /// 위젯 자료의 학기마다 항목 하나씩(같은 열쇠는 한 번)
    static func watches(_ d: WidgetData?) -> [Watch] {
        var out: [Watch] = []
        for t in d?.terms ?? [] {
            let all = t.days.flatMap { $0 } + t.untimedItems // 시간이 정해지지 않은 강의도: '시간이 정해졌어요'가 이들의 것이다(update277)
            for l in all where !l.key.isEmpty && !out.contains(where: { $0.sem == t.sem && $0.key == l.key }) {
                out.append(Watch(sem: t.sem, key: l.key, name: l.name, tt: t.id))
            }
        }
        return out
    }

    private static let checkNotice = "수업 공지도 확인해 주세요" // 법무 11/13 ③. 글 끝에 줄을 바꿔

    private static let lineLength = 24 // 바뀐 것을 한 줄에 쓰는 길이

    /// 전에는 안 정해져 있었나(export_web.py meetings_text 의 글)
    private static func undecided(_ was: String) -> Bool {
        return was == "강의실 미정" || was == "시간 미정"
    }

    /// 바뀐 것 하나의 제목. 안 정해졌던 것이 정해진 것은 바뀐 것이 아니다
    static func titleOf(_ name: String, _ what: String, _ was: String) -> String {
        if what == "빠짐" { return "\(name) 분반이 수강편람에서 빠졌어요" }
        return "\(name) \(what)" + (undecided(was) ? "이 정해졌어요" : "이 바뀌었어요") // 시간이, 강의실이, 시간과 강의실이
    }

    /// 바뀐 것 하나의 줄들: '81동 101호에서 83동 201호로'(사용자 12/17). 한 줄에 쓰기에 길면 '에서' 뒤에서 나누고, 전 값이 없거나 안 정해져 있었으면 새 값만
    static func changed(_ now: String, _ was: String) -> [String] {
        if was.isEmpty || undecided(was) { return [now] }
        let from = "\(was)에서"
        let to = now + toward(now)
        return from.count + 1 + to.count <= lineLength ? ["\(from) \(to)"] : [from, to]
    }

    /// 조사 '로'와 '으로': 읽는 대로 붙인다. 시각은 '12:00로'(열두 시로), '11:45으로'(사십오 분으로), 그 밖은 끝 글자의 받침(없거나 ㄹ 이면 '로')
    /// 수업 시간의 일부에만 쓰는 강의실 뒤의 시각 '(15:30~16:45)'(update237)은 빼고 그 앞 글자를 본다: '105~107호(15:30~16:45)로'
    static func toward(_ full: String) -> String {
        let text = full.replacingOccurrences(of: "\\([0-9]{2}:[0-9]{2}~[0-9]{2}:[0-9]{2}\\)$", with: "", options: .regularExpression)
        if text.range(of: ":[0-9]{2}$", options: .regularExpression) != nil { return text.hasSuffix(":00") ? "로" : "으로" }
        guard let last = text.last(where: { $0.isLetter || $0.isNumber }) else { return "로" } // 끝의 괄호는 읽지 않는다
        if let code = last.unicodeScalars.first?.value, code >= 0xAC00, code <= 0xD7A3 {
            let tail = (code - 0xAC00) % 28
            return tail == 0 || tail == 8 ? "로" : "으로"
        }
        return "036MNmn".contains(last) ? "으로" : "로" // 영, 삼, 육, 엠, 엔
    }

    private struct Hit {
        var watch: Watch
        var what: String
        var now: String
        var was: String
        var basis: String
        var change: String // 바뀜 id
    }

    /// json = notify.json 글, seen·terms = 지난번 Result 의 값(처음이면 terms 가 nil). 자료가 깨졌으면 nil(본 것은 그대로 둔다)
    static func check(_ json: String, _ watch: [Watch], seen: String?, terms: [String]?) -> Result? {
        guard let root = (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [String: Any],
              let v = root["v"] as? Int, v >= 1 else { return nil }
        let first = terms == nil
        var notes: [Note] = []
        var known = terms ?? []
        // ① 새 학기(목록은 새 학기가 앞)
        let rawTerms = root["terms"] as? [Any] ?? []
        var ids: [String] = []
        for case let t as [String: Any] in rawTerms {
            guard let id = t["id"] as? String, id.range(of: "^[0-9]{4}-[12SW]$", options: .regularExpression) != nil else { continue }
            ids.append(id)
            if !first && !known.contains(id) {
                notes.append(Note(id: "book:term:\(id)", title: "\(t["name"] as? String ?? id) 수강편람이 나왔어요", text: "", url: WidgetData.openUrl(id, -1)))
            }
        }
        for id in ids where !known.contains(id) { known.append(id) }
        // ② 담은 과목의 바뀜(뒤의 바뀜이 앞의 것을 덮는다)
        var last = seen ?? ""
        let changes = root["changes"] as? [Any] ?? []
        var hits: [Hit] = []
        for case let c as [String: Any] in changes {
            guard let id = c["id"] as? String, !id.isEmpty else { continue }
            let fresh = !first && (seen == nil || id > seen!)
            if id > last { last = id }
            guard fresh, let sections = c["sections"] as? [String: Any] else { continue }
            let term = c["term"] as? String ?? ""
            for w in watch where w.sem == term {
                guard let s = sections[w.key] as? [String: Any] else { continue }
                let hit = Hit(watch: w, what: s["what"] as? String ?? "강의실", now: s["now"] as? String ?? "", was: s["was"] as? String ?? "",
                              basis: c["basis"] as? String ?? "수강편람 기준", change: id)
                if let i = hits.firstIndex(where: { $0.watch.sem == w.sem && $0.watch.key == w.key }) { hits[i] = hit } else { hits.append(hit) }
            }
        }
        if hits.count == 1 {
            let h = hits[0]
            let news = h.what == "빠짐" || h.now.isEmpty ? [] : changed(h.now, h.was)
            notes.append(Note(id: "book:\(h.watch.sem):\(h.watch.key):\(h.change)", title: titleOf(h.watch.name, h.what, h.was),
                              text: (news + [h.basis, checkNotice]).joined(separator: "\n"), url: WidgetData.itemUrl(h.watch.sem, h.watch.tt, h.watch.key)))
        } else if hits.count > 1 {
            var names: [String] = []
            for h in hits where !names.contains(h.watch.name) { names.append(h.watch.name) }
            let newest = hits.reduce(hits[0]) { $1.change >= $0.change ? $1 : $0 }
            notes.append(Note(id: "book:many:\(newest.change)", title: "담은 과목 \(hits.count)개가 바뀌었어요",
                              text: [names.joined(separator: ", "), newest.basis, checkNotice].joined(separator: "\n"), url: WidgetData.openUrl(newest.watch.sem, -1)))
        }
        return Result(notes: notes, seen: last, terms: known)
    }
}
