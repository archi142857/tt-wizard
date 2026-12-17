import Darwin
import Foundation

/// 캘린더 파일 하나를 이 폰 안(127.0.0.1)에서만 건네는 작은 서버 — 백엔드 update215.
/// iOS 에서 캘린더 파일의 일정을 한 번에 넣는 창('모두 추가')은 Safari 가 파일 주소를 열 때만 뜬다: 공유 시트에는 캘린더가 없고, 앱 안 미리보기에는 넣는 단추가 없다
/// (12/17 시뮬레이터 iOS 26.5 에서 길마다 본 것). 그래서 ImagePlugin.openCalendar 가 이 주소를 앱 안 Safari 로 연다. 파일은 폰 밖으로 나가지 않고 인터넷이 없어도 된다.
///   /열쇠/                쪽 하나. 열리면 곧바로 파일로 간다. 넣는 창을 닫으면 이 쪽이 남아서 '앱으로 돌아가기'를 둔다
///   /열쇠/timetable.ics   캘린더 파일
///   /열쇠/done            '앱으로 돌아가기': 앱이 Safari 를 닫는다
/// 열쇠는 열 때마다 새로 만든다. 같은 폰의 다른 앱이 이 주소로 와도 시간표를 읽지 못한다.
/// 소켓을 바로 쓴다: 앱이 뒤에 갔다 오면 닫고 같은 번호로 다시 열어야 떠 있는 쪽의 단추가 되는데, Network 의 NWListener 는 닫히는 때를 알 수 없어서 바로 다시 열면 그 번호를 받지 못했다(12/17 맥의 CalendarTests)
final class CalendarPage {
    private let file: Data
    private let key: String
    private let done: () -> Void
    private let queue = DispatchQueue(label: "com.ttwizard.app.calendar")
    private let replies = DispatchQueue(label: "com.ttwizard.app.calendar.replies", attributes: .concurrent)
    // 아래 넷은 queue 에서만 만진다
    private var ear: DispatchSourceRead? // 듣는 소켓
    private var port: UInt16 = 0 // 처음 열 때 빈 번호를 받고, 그다음부터는 그 번호
    private var wanted = false // 마지막에 부른 것이 open 인가(close 면 거짓)
    private var closing: [() -> Void] = [] // 앞의 소켓이 닫히면 할 일

    init(_ file: Data, key: String = UUID().uuidString.lowercased(), done: @escaping () -> Void) {
        self.file = file
        self.key = key
        self.done = done
    }

    deinit {
        ear?.cancel()
    }

    /// 듣기 시작하고 쪽의 주소를 준다(못 열면 nil). 앱이 뒤로 가면 시스템이 소켓을 거두기도 해서, 돌아올 때 다시 부른다: 앞의 것을 닫고 같은 번호로 연다
    func open(_ ready: @escaping (URL?) -> Void) {
        queue.async {
            self.wanted = true
            self.shut {
                if self.wanted && self.ear == nil { self.hear() }
                ready(self.ear == nil ? nil : URL(string: "http://127.0.0.1:\(self.port)/\(self.key)/"))
            }
        }
    }

    func close() {
        queue.async {
            self.wanted = false
            self.shut {}
        }
    }

    /// 듣던 소켓을 닫고 after 를 부른다. 소켓은 시스템이 손을 뗀 다음(취소를 알려 올 때) 닫아야 해서 조금 뒤일 수 있다
    private func shut(_ after: @escaping () -> Void) {
        if let old = ear {
            ear = nil
            closing.append(after)
            old.cancel()
        } else if closing.isEmpty {
            after()
        } else {
            closing.append(after)
        }
    }

    private func hear() {
        guard let (socket, number) = CalendarPage.listener(port) else { return }
        let source = DispatchSource.makeReadSource(fileDescriptor: socket, queue: queue)
        source.setEventHandler { [weak self] in
            self?.take(socket)
        }
        source.setCancelHandler { [weak self] in
            _ = Darwin.close(socket)
            guard let self = self else { return }
            let waiting = self.closing
            self.closing = []
            for after in waiting { after() }
        }
        source.resume()
        port = number
        ear = source
    }

    /// 127.0.0.1 에서 듣는 소켓과 그 번호(port 가 0이면 빈 번호). 127.0.0.1 이라 같은 와이파이의 다른 기기는 올 수 없다
    private static func listener(_ port: UInt16) -> (Int32, UInt16)? {
        let socket = Darwin.socket(AF_INET, SOCK_STREAM, 0)
        guard socket >= 0 else { return nil }
        var yes: Int32 = 1
        _ = setsockopt(socket, SOL_SOCKET, SO_REUSEADDR, &yes, socklen_t(MemoryLayout<Int32>.size)) // 방금 끊은 연결의 자취가 남아 있어도 같은 번호로
        _ = fcntl(socket, F_SETFL, O_NONBLOCK) // 받기 전에 끊긴 연결을 기다리며 멈추지 않게
        let size = socklen_t(MemoryLayout<sockaddr_in>.size)
        var name = sockaddr_in()
        name.sin_len = UInt8(size)
        name.sin_family = sa_family_t(AF_INET)
        name.sin_port = port.bigEndian
        name.sin_addr.s_addr = inet_addr("127.0.0.1")
        let heard: Bool = withUnsafeMutablePointer(to: &name) { pointer in
            pointer.withMemoryRebound(to: sockaddr.self, capacity: 1) { (at: UnsafeMutablePointer<sockaddr>) -> Bool in
                var length = size
                guard Darwin.bind(socket, at, size) == 0, Darwin.listen(socket, 16) == 0 else { return false }
                return getsockname(socket, at, &length) == 0 // 받은 번호
            }
        }
        guard heard else {
            _ = Darwin.close(socket)
            return nil
        }
        return (socket, UInt16(bigEndian: name.sin_port))
    }

    /// 온 연결 하나를 받는다. 답은 따로 한다: Safari 는 말 없이 미리 이어 두는 연결도 있어서, 그것을 기다리는 동안 다른 것이 밀리지 않게
    private func take(_ socket: Int32) {
        let one = accept(socket, nil, nil)
        if one < 0 {
            if errno != EAGAIN && errno != EINTR && errno != ECONNABORTED { shut {} } // 시스템이 거둔 소켓이다. 앱이 돌아올 때 다시 연다
            return
        }
        var yes: Int32 = 1
        var limit = timeval(tv_sec: 5, tv_usec: 0)
        _ = fcntl(one, F_SETFL, 0) // 듣는 소켓을 따라 기다리지 않게 되어 있다
        _ = setsockopt(one, SOL_SOCKET, SO_NOSIGPIPE, &yes, socklen_t(MemoryLayout<Int32>.size)) // 끊긴 곳에 써도 앱이 꺼지지 않게
        _ = setsockopt(one, SOL_SOCKET, SO_RCVTIMEO, &limit, socklen_t(MemoryLayout<timeval>.size))
        _ = setsockopt(one, SOL_SOCKET, SO_SNDTIMEO, &limit, socklen_t(MemoryLayout<timeval>.size))
        replies.async {
            self.answer(one)
        }
    }

    /// 요청 하나를 읽고 답하고 끊는다. 5초 동안 말이 없으면 그냥 끊는다
    private func answer(_ one: Int32) {
        defer { _ = Darwin.close(one) }
        let room = 4096
        var part = [UInt8](repeating: 0, count: room)
        var request = Data()
        while request.count < 65_536 {
            let got = recv(one, &part, room, 0)
            guard got > 0 else { return }
            request.append(contentsOf: part.prefix(got))
            guard let path = CalendarPage.path(request) else { continue }
            let reply = [UInt8](CalendarPage.reply(to: path, key: key, file: file))
            var sent = 0
            while sent < reply.count {
                let rest = Array(reply[sent...])
                let went = send(one, rest, rest.count, 0)
                guard went > 0 else { return }
                sent += went
            }
            if path == "/\(key)/done" { done() }
            return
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

    /// 넣는 창 뒤에 있는 쪽. 색은 기본 테마와 같고(scripts/legal_pages.py 의 페이지와도), 다크는 폰의 설정을 따른다.
    /// 카드는 1.5초 뒤에 보인다: 넣는 창이 뜨기도 전에 '추가했나요?'를 읽지 않게(라이팅, 디자인 12/17)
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
    main { max-width: 30rem; margin: 0 auto; padding: 24px 20px 12px; border-radius: 20px; background: var(--card); animation: show 1ms 1.5s backwards; }
    @keyframes show { from { visibility: hidden; } }
    h1 { margin: 0 0 8px; color: var(--heading); font: -apple-system-title2; font-weight: 700; }
    p { margin: 0 0 20px; }
    a { display: flex; align-items: center; justify-content: center; min-height: 52px; border-radius: 16px; color: var(--accent-text); font-weight: 700; text-decoration: none; }
    a:not(.back) { font-weight: 500; }
    a.back { background: var(--accent); color: #ffffff; }
    </style>
    </head>
    <body>
    <main>
    <h1>캘린더에 추가했나요?</h1>
    <p>추가하지 못했으면 창을 다시 열어 주세요</p>
    <a class="back" href="done">앱으로 돌아가기</a>
    <a href="timetable.ics">창 다시 열기</a>
    </main>
    <script>addEventListener("load", () => setTimeout(() => { location.href = "timetable.ics"; }, 200));</script>
    </body>
    </html>
    """
}
