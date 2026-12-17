import Foundation
import Network

/// 캘린더 파일 하나를 이 폰 안(127.0.0.1)에서만 건네는 작은 서버 — 백엔드 update215.
/// iOS 에서 캘린더 파일의 일정을 한 번에 넣는 창('모두 추가')은 Safari 가 파일 주소를 열 때만 뜬다: 공유 시트에는 캘린더가 없고, 앱 안 미리보기에는 넣는 단추가 없다
/// (12/17 시뮬레이터 iOS 26.5 에서 길마다 본 것). 그래서 ImagePlugin.openCalendar 가 이 주소를 앱 안 Safari 로 연다. 파일은 폰 밖으로 나가지 않고 인터넷이 없어도 된다.
///   /열쇠/                쪽 하나. 열리면 곧바로 파일로 간다. 넣는 창을 닫으면 이 쪽이 남아서 '앱으로 돌아가기'를 둔다
///   /열쇠/timetable.ics   캘린더 파일
///   /열쇠/done            '앱으로 돌아가기': 앱이 Safari 를 닫는다
/// 열쇠는 열 때마다 새로 만든다. 같은 폰의 다른 앱이 이 주소로 와도 시간표를 읽지 못한다
final class CalendarPage {
    private let file: Data
    private let key: String
    private let done: () -> Void
    private let queue = DispatchQueue(label: "com.ttwizard.app.calendar")
    // 아래 셋은 queue 에서만 만진다
    private var listener: NWListener?
    private var port = NWEndpoint.Port.any
    private var waiting: ((URL?) -> Void)?

    init(_ file: Data, key: String = UUID().uuidString.lowercased(), done: @escaping () -> Void) {
        self.file = file
        self.key = key
        self.done = done
    }

    /// 듣기 시작하고 쪽의 주소를 준다(못 열면 nil). 앱이 뒤로 가면 시스템이 이 연결을 거두기도 해서, 돌아올 때 같은 번호로 다시 부른다
    func open(_ ready: @escaping (URL?) -> Void) {
        queue.async {
            self.listener?.cancel()
            self.waiting = ready
            let rules = NWParameters.tcp
            rules.requiredInterfaceType = .loopback
            rules.allowLocalEndpointReuse = true
            guard let listener = try? NWListener(using: rules, on: self.port) else {
                self.tell(nil)
                return
            }
            self.listener = listener
            listener.stateUpdateHandler = { [weak self, weak listener] state in
                guard let self = self, let listener = listener, listener === self.listener else { return }
                switch state {
                case .ready:
                    if let port = listener.port { self.port = port }
                    self.tell(URL(string: "http://127.0.0.1:\(self.port.rawValue)/\(self.key)/"))
                case .failed:
                    self.tell(nil)
                default:
                    break
                }
            }
            listener.newConnectionHandler = { [weak self] connection in
                self?.take(connection)
            }
            listener.start(queue: self.queue)
            self.queue.asyncAfter(deadline: .now() + 3) { [weak self] in
                self?.tell(nil) // 이미 알렸으면 아무 일도 없다
            }
        }
    }

    func close() {
        queue.async {
            self.listener?.cancel()
            self.listener = nil
        }
    }

    private func tell(_ page: URL?) {
        let ready = waiting
        waiting = nil
        ready?(page)
    }

    private func take(_ connection: NWConnection) {
        connection.start(queue: queue)
        read(connection, Data())
    }

    private func read(_ connection: NWConnection, _ before: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 16_384) { [weak self] part, _, ended, error in
            guard let self = self else {
                connection.cancel()
                return
            }
            let request = before + (part ?? Data())
            if let path = CalendarPage.path(request) {
                let reply = CalendarPage.reply(to: path, key: self.key, file: self.file)
                connection.send(content: reply, completion: .contentProcessed { _ in
                    connection.cancel()
                })
                if path == "/\(self.key)/done" { self.done() }
            } else if ended || error != nil || request.count > 65_536 {
                connection.cancel()
            } else {
                self.read(connection, request)
            }
        }
    }

    /// 요청의 머리가 다 왔으면 달라는 주소(GET 이 아니면 빈 글), 덜 왔으면 nil
    static func path(_ request: Data) -> String? {
        guard request.range(of: Data("\r\n\r\n".utf8)) != nil else { return nil }
        let words = String(decoding: request, as: UTF8.self).prefix(while: { !$0.isNewline }).split(separator: " ")
        return words.count == 3 && words[0] == "GET" ? String(words[1]) : ""
    }

    static func reply(to path: String, key: String, file: Data) -> Data {
        switch path {
        case "/\(key)/":
            return reply("200 OK", "text/html; charset=utf-8", Data(html.utf8))
        case "/\(key)/timetable.ics":
            return reply("200 OK", "text/calendar; charset=utf-8", file)
        case "/\(key)/done":
            return reply("204 No Content", nil, Data())
        default:
            return reply("404 Not Found", nil, Data())
        }
    }

    private static func reply(_ status: String, _ kind: String?, _ body: Data) -> Data {
        var head = "HTTP/1.1 \(status)\r\n"
        if let kind = kind { head += "Content-Type: \(kind)\r\nContent-Length: \(body.count)\r\n" }
        head += "Cache-Control: no-store\r\nConnection: close\r\n\r\n"
        return Data(head.utf8) + body
    }

    /// 넣는 창 뒤에 있는 쪽. 색은 기본 테마와 같고(scripts/legal_pages.py 의 페이지와도), 다크는 폰의 설정을 따른다
    static let html = """
    <!doctype html>
    <html lang="ko">
    <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>TT Wizard</title>
    <style>
    :root { color-scheme: light dark; --bg: #eef0ff; --card: #ffffff; --heading: #1d2a78; --text: #51596a; --accent: #415fec; --accent-text: #415fec; }
    @media (prefers-color-scheme: dark) { :root { --bg: #16171b; --card: #1e2026; --heading: #e5e8f0; --text: #c8cad2; --accent: #4d6ce0; --accent-text: #a2b5fa; } }
    body { margin: 0; padding: 20px; background: var(--bg); color: var(--text); font: -apple-system-body; }
    main { max-width: 30rem; margin: 0 auto; padding: 24px 20px 12px; border-radius: 20px; background: var(--card); }
    h1 { margin: 0 0 8px; color: var(--heading); font: -apple-system-title2; font-weight: 700; }
    p { margin: 0 0 20px; }
    a { display: flex; align-items: center; justify-content: center; min-height: 52px; border-radius: 16px; color: var(--accent-text); font-weight: 700; text-decoration: none; }
    a.back { background: var(--accent); color: #ffffff; }
    </style>
    </head>
    <body>
    <main>
    <h1>캘린더에 추가했나요?</h1>
    <p>추가했으면 앱으로 돌아가 주세요.</p>
    <a class="back" href="done">앱으로 돌아가기</a>
    <a href="timetable.ics">다시 열기</a>
    </main>
    <script>addEventListener("load", () => setTimeout(() => { location.href = "timetable.ics"; }, 200));</script>
    </body>
    </html>
    """
}
