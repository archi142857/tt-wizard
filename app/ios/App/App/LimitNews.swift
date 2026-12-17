import Foundation

/// 계정 알림 — 백엔드 update219. 안드로이드 LimitNews.java 와 같은 규칙이다: 이용이 제한된 본인에게 앱을 켜지 않아도 알린다(무엇을 왜 묻는지는 그 파일 머리와 docs/app.md '폰 알림').
/// 로그인은 웹 화면 안에만 있어서 account.js 가 로그인한 계정을 맡긴다(Watch). 맡은 것과 지난 일은 Notifier 가 기기의 파일 하나에 둔다.
/// 화면 코드와 알림 코드를 쓰지 않는다(Tests/GoldenTests.swift 가 안드로이드 판과 견준다). 때는 안드로이드처럼 ms 로 적는다.
enum LimitNews {

    /// 이때부터 묻는다: 2026년 12월 31일 0시(한국). account.js 의 RESTRICT_FROM, firestore.rules 의 restrictOpen 과 같은 날
    static let from = 1_798_642_800_000
    /// 하루에 한 번: 시스템이 깨우는 때가 아침과 저녁 둘(BookNews.slots)이라 스무 시간이 지났으면 묻는다
    static let every = 20 * 60 * 60_000
    /// 누르면 친구 탭(맨 위에 이용 제한 카드)
    static let openUrl = "https://archi142857.github.io/tt-wizard/#tab=friends"

    private static let tokenUrl = "https://securetoken.googleapis.com/v1/token?key="
    private static let storeUrl = "https://firestore.googleapis.com/v1/projects/"
    private static let tempNick = "임시 닉네임" // account.js 의 TEMP_NICK

    /// 맡아 둔 계정과 지난 일
    struct Watch: Codable, Equatable {
        var uid: String
        var token: String // Firebase 로그인을 이어 가는 토큰(refresh token)
        var key: String // 웹 설정의 apiKey
        var project: String // 웹 설정의 projectId
        var seen = 0 // 이때 걸린 제한까지는 알렸거나 앱에서 봤다(ms)
        var last = 0 // 마지막으로 물은 때. 없으면 0
        var told = 0 // 마지막으로 알린 때. 없으면 0
    }

    /// 화면이 맡긴 계정. 같은 계정이면 지난 일(old)을 잇는다. 빠진 칸이 있으면 nil
    static func watch(uid: String?, token: String?, key: String?, project: String?, old: Watch?) -> Watch? {
        guard let uid = uid, let token = token, let key = key, let project = project, !token.isEmpty, !key.isEmpty,
              fits(uid, "^[A-Za-z0-9]{1,128}$"), fits(project, "^[a-z0-9-]{1,64}$") else { return nil }
        var w = Watch(uid: uid, token: token, key: key, project: project)
        if let old = old, old.uid == uid {
            w.seen = old.seen
            w.last = old.last
            w.told = old.told
        }
        return w
    }

    /// 서버의 답
    struct Reply {
        var status: Int
        var body: String
    }

    /// 서버에 묻는 일(Notifier.query): 주소, 로그인 증명(없으면 nil), 보낼 글(없으면 nil)
    typealias Ask = (String, String?, String?) async throws -> Reply

    struct Note: Equatable {
        var id: String
        var title: String
        var text: String
    }

    struct Result {
        var keep: Watch? // 새로 적어 둘 것. nil 이면 그 로그인은 이제 안 되니 맡은 것을 지운다
        var note: Note? // 알릴 것. 없으면 nil
    }

    /// 지금 물을 때인가(기기 시각이 뒤로 갔으면 바로)
    static func due(_ w: Watch, _ now: Moment) -> Bool {
        let at = millis(now.date)
        return at >= from && (at - w.last >= every || at < w.last)
    }

    /// 본인의 제한을 묻고 알릴 것을 고른다. 서버에 안 닿았거나 모르는 답이면 nil(맡은 것은 그대로 두고 다음에 깨었을 때 다시 묻는다)
    static func look(_ w: Watch, _ now: Moment, _ ask: Ask) async -> Result? {
        do {
            let login = try await ask(tokenUrl + code(w.key), nil, "grant_type=refresh_token&refresh_token=" + code(w.token))
            if login.status == 400 { return Result(keep: nil, note: nil) } // 다른 데서 계정을 지웠거나 로그인이 끊겼다. 다시 로그인하면 앱이 새로 맡긴다
            let passed = object(login.body)
            guard login.status == 200, let proof = passed["id_token"] as? String, !proof.isEmpty else { return nil }
            var next = w
            next.last = millis(now.date)
            if let fresh = passed["refresh_token"] as? String, !fresh.isEmpty { next.token = fresh } // 서버가 새것을 줄 때가 있다
            let limit = try await fields(w, ask, proof, "restrictions", ["rename", "from", "days"])
            let start = stamp(limit["from"]?["timestampValue"] as? String ?? "")
            if start <= w.seen { return Result(keep: next, note: nil) } // 제한이 없거나, 이미 알렸거나 앱에서 봤다
            let end = start + (Int(limit["days"]?["integerValue"] as? String ?? "") ?? 0) * 24 * 60 * 60_000
            var note: Note?
            if end > next.last {
                note = Note(id: "limit:\(start)", title: "친구 기능 일부가 정지됐어요", text: when(end, now.calendar) + "까지예요. 사유는 앱에서 확인해 주세요.")
            } else if limit["rename"]?["booleanValue"] as? Bool == true {
                let profile = try await fields(w, ask, proof, "profiles", ["nick"])
                if profile["nick"]?["stringValue"] as? String == tempNick { // 그사이 새로 정했으면 알릴 것이 없다
                    note = Note(id: "limit:\(start)", title: "닉네임이 임시 닉네임으로 바뀌었어요", text: "앱에서 사유를 보고 새 닉네임을 정해 주세요")
                }
            }
            if note != nil {
                next.seen = start
                next.told = next.last
            }
            return Result(keep: next, note: note)
        } catch {
            return nil
        }
    }

    /// 본인의 문서 하나에서 names 칸만. 없거나 규칙이 막으면 빈 것, 그 밖의 답은 오류
    private static func fields(_ w: Watch, _ ask: Ask, _ proof: String, _ folder: String, _ names: [String]) async throws -> [String: [String: Any]] {
        let mask = names.map { "mask.fieldPaths=" + $0 }.joined(separator: "&")
        let r = try await ask("\(storeUrl)\(w.project)/databases/(default)/documents/\(folder)/\(w.uid)?\(mask)", proof, nil)
        if r.status == 404 || r.status == 403 { return [:] }
        if r.status != 200 { throw URLError(.badServerResponse) }
        return object(r.body)["fields"] as? [String: [String: Any]] ?? [:]
    }

    private static func object(_ json: String) -> [String: Any] {
        return (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [String: Any] ?? [:]
    }

    private static func fits(_ text: String, _ pattern: String) -> Bool {
        return text.range(of: pattern, options: .regularExpression) != nil
    }

    private static func code(_ text: String) -> String {
        let plain = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._*")
        return text.addingPercentEncoding(withAllowedCharacters: plain) ?? ""
    }

    private static func millis(_ date: Date) -> Int {
        return Int(date.timeIntervalSince1970 * 1000)
    }

    /// 서버의 시각 '2026-12-31T05:32:10.123456Z' → ms(아래는 버린다: account.js 도 그렇게 넘긴다). 모르는 꼴이면 0
    private static func stamp(_ text: String) -> Int {
        guard fits(text, "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]{1,9})?Z$") else { return 0 }
        let n = text.dropLast().split(whereSeparator: { "-T:.".contains($0) }).map { String($0) }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0) ?? calendar.timeZone
        let parts = DateComponents(year: Int(n[0]), month: Int(n[1]), day: Int(n[2]), hour: Int(n[3]), minute: Int(n[4]), second: Int(n[5]))
        guard let date = calendar.date(from: parts) else { return 0 }
        return millis(date) + (n.count > 6 ? Int((n[6] + "00").prefix(3)) ?? 0 : 0)
    }

    /// '1월 7일 14:32'(기기의 시간대. 앱의 이용 제한 카드와 같은 글)
    private static func when(_ ms: Int, _ calendar: Calendar) -> String {
        let m = Moment(Date(timeIntervalSince1970: Double(ms) / 1000), calendar)
        return "\(m.month)월 \(m.day)일 \(WidgetData.hm(m.minute))"
    }
}
