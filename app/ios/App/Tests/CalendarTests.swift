import Network
import XCTest

/// 캘린더 파일을 이 폰 안에서만 건네는 서버(CalendarPage) — 백엔드 update215. Safari 가 파일을 열고 일정을 넣는 것은 둘러보기(scripts/ios_tour.py)가 본다
final class CalendarTests: XCTestCase {
    private let file = Data("BEGIN:VCALENDAR\r\nSUMMARY:생명과학 1\r\nEND:VCALENDAR\r\n".utf8)

    private func text(_ data: Data) -> String {
        return String(decoding: data, as: UTF8.self)
    }

    func testPath() {
        func path(_ request: String) -> String? {
            return CalendarPage.path(Data(request.utf8))
        }
        XCTAssertEqual(path("GET /k/timetable.ics HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n"), "/k/timetable.ics")
        XCTAssertEqual(path("POST /k/ HTTP/1.1\r\n\r\n"), "")
        XCTAssertEqual(path("\r\n\r\n"), "")
        for part in ["", "GET /k/ HTTP/1.1", "GET /k/ HTTP/1.1\r\n"] { XCTAssertNil(path(part), part) } // 덜 왔다
    }

    func testReply() {
        func reply(_ path: String) -> String {
            return text(CalendarPage.reply(to: path, key: "k", file: file))
        }
        let calendar = reply("/k/timetable.ics")
        XCTAssertTrue(calendar.hasPrefix("HTTP/1.1 200 OK\r\nContent-Type: text/calendar; charset=utf-8\r\nContent-Length: \(file.count)\r\n"))
        XCTAssertTrue(calendar.hasSuffix("\r\nConnection: close\r\n\r\n" + text(file)))
        let page = reply("/k/")
        XCTAssertTrue(page.hasPrefix("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\n"))
        for link in ["href=\"done\"", "href=\"timetable.ics\"", "location.href = \"timetable.ics\""] { XCTAssertTrue(page.contains(link), link) }
        XCTAssertTrue(reply("/k/done").hasPrefix("HTTP/1.1 204 No Content\r\n"))
        for wrong in ["", "/", "/k", "/timetable.ics", "/other/timetable.ics", "/k/timetable.ics?x", "/favicon.ico"] {
            XCTAssertTrue(reply(wrong).hasPrefix("HTTP/1.1 404 Not Found\r\n"), wrong)
            XCTAssertFalse(reply(wrong).contains("VCALENDAR"), wrong)
        }
    }

    /// 주소를 열어 파일을 받고, 앱이 뒤에 갔다 올 때마다 같은 번호로 다시 열리고, '앱으로 돌아가기'를 알리나
    func testServes() throws {
        let pressed = expectation(description: "앱으로 돌아가기")
        let server = CalendarPage(file, key: "k") { pressed.fulfill() }
        let page = try XCTUnwrap(start(server))
        XCTAssertEqual(page.absoluteString, "http://127.0.0.1:\(page.port ?? 0)/k/")
        let port = try XCTUnwrap(NWEndpoint.Port(rawValue: UInt16(page.port ?? 0)))
        let silent = NWConnection(host: "127.0.0.1", port: port, using: .tcp) // 말 없이 이어 둔 연결(Safari 도 이렇게 한다)이 다른 것을 막지 않는다
        silent.start(queue: .main)
        XCTAssertTrue(try get(page, "/k/").contains("앱으로 돌아가기"))
        XCTAssertTrue(try get(page, "/k/timetable.ics").hasSuffix(text(file)))
        for _ in 0..<3 { // 앱이 뒤에 갔다 왔다
            XCTAssertEqual(start(server), page)
            XCTAssertTrue(try get(page, "/k/timetable.ics").hasSuffix(text(file)))
        }
        XCTAssertTrue(try get(page, "/k/done").hasPrefix("HTTP/1.1 204"))
        wait(for: [pressed], timeout: 5)
        silent.cancel()
        server.close()
        let other = CalendarPage(file, key: "k2") {}
        let second = try XCTUnwrap(start(other))
        XCTAssertTrue(try get(second, "/k2/timetable.ics").hasSuffix(text(file)))
        XCTAssertTrue(try get(second, "/k/timetable.ics").hasPrefix("HTTP/1.1 404")) // 열쇠는 열 때마다 다르다
        other.close()
    }

    private func start(_ server: CalendarPage) -> URL? {
        let opened = expectation(description: "열림")
        var page: URL?
        server.open { url in
            page = url
            opened.fulfill()
        }
        wait(for: [opened], timeout: 10)
        return page
    }

    private func get(_ page: URL, _ path: String) throws -> String {
        let port = try XCTUnwrap(NWEndpoint.Port(rawValue: UInt16(page.port ?? 0)))
        let ended = expectation(description: path)
        let one = Getter(port, path) { ended.fulfill() }
        wait(for: [ended], timeout: 10)
        return text(one.got)
    }
}

/// 주소 하나의 답을 머리까지 그대로 받는다
private final class Getter {
    private(set) var got = Data()
    private let connection: NWConnection
    private let ended: () -> Void

    init(_ port: NWEndpoint.Port, _ path: String, ended: @escaping () -> Void) {
        connection = NWConnection(host: "127.0.0.1", port: port, using: .tcp)
        self.ended = ended
        connection.start(queue: .main)
        connection.send(content: Data("GET \(path) HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n".utf8), completion: .contentProcessed { _ in })
        more()
    }

    private func more() {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 65_536) { part, _, done, error in
            self.got.append(part ?? Data())
            if done || error != nil {
                self.connection.cancel()
                self.ended()
            } else {
                self.more()
            }
        }
    }
}
