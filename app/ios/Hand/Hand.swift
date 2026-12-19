import XCTest

/// 시뮬레이터 순회(scripts/ios_tour.py)의 손 — 백엔드 update215. 앱 화면 밖의 것(홈 화면, 위젯, 알림, 권한 창, 공유 창)과 키보드는 화면 안의 조각(tests/ios_tour.js)이 만질 수 없어서
/// UI 시험 하나가 손 노릇을 한다. 맥의 스크립트가 폴더(HAND)에 1.json, 2.json … 을 차례로 두면 하나씩 하고 1.out.json … 에 답을 적는다.
///   { do, in, kind, names, part, index, wait, seconds, text, at: [x, y], to: [x, y], shot } → { ok, why?, frame?, label?, value?, tree? }
///   state 의 답에는 front(그 앱이 앞에 있나)가 있다. in 은 app(우리 앱), home(홈 화면과 시스템 창), 그 밖에는 앱의 번들 이름. names 는 글이나 식별자의 후보로, 먼저 찾은 것을 쓴다(시뮬레이터의 말이 영어일 수도 한국어일 수도 있다)
/// 찾지 못해도 시험을 떨어뜨리지 않고 못 찾았다고 적는다. 무엇이 맞는지는 스크립트가 본다.
final class HandTests: XCTestCase {
    @MainActor
    func testHand() throws {
        guard let room = ProcessInfo.processInfo.environment["HAND"], !room.isEmpty else { throw XCTSkip("HAND 가 없다") }
        continueAfterFailure = true
        let arm = Arm(room: URL(fileURLWithPath: room))
        arm.write(["ok": true], to: "ready.json")
        var number = 1
        var last = Date()
        while Date().timeIntervalSince(last) < 1500 { // 스크립트가 죽었으면 저절로 끝난다
            guard let job = arm.read("\(number).json") else {
                RunLoop.current.run(until: Date().addingTimeInterval(0.15))
                continue
            }
            if job["do"] as? String == "stop" { break }
            arm.write(arm.act(job), to: "\(number).out.json")
            number += 1
            last = Date()
        }
    }
}

@MainActor
private final class Arm {
    private let room: URL
    private let app = XCUIApplication(bundleIdentifier: "com.ttwizard.app")
    private let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    init(room: URL) {
        self.room = room
    }

    func read(_ name: String) -> [String: Any]? {
        guard let data = try? Data(contentsOf: room.appendingPathComponent(name)) else { return nil }
        return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
    }

    func write(_ answer: [String: Any], to name: String) {
        guard JSONSerialization.isValidJSONObject(answer), let data = try? JSONSerialization.data(withJSONObject: answer) else { return }
        try? data.write(to: room.appendingPathComponent(name), options: .atomic)
    }

    func act(_ job: [String: Any]) -> [String: Any] {
        let place = application(job["in"] as? String ?? "app")
        let seconds = job["seconds"] as? Double ?? 1
        switch job["do"] as? String ?? "" {
        case "home":
            XCUIDevice.shared.press(.home)
        case "front":
            place.activate()
        case "quit":
            place.terminate()
        case "turn":
            XCUIDevice.shared.orientation = (job["text"] as? String) == "left" ? .landscapeLeft : .portrait
        case "tree":
            return ["ok": true, "tree": place.debugDescription]
        case "state":
            return ["ok": true, "front": place.state == .runningForeground]
        case "shot": // 그 자리에서 찍는다. 맥에서 찍는 simctl 은 홈 화면의 아이콘이 흔들리는 동안 한참 걸릴 때가 있다
            let picture = XCUIScreen.main.screenshot()
            try? picture.pngRepresentation.write(to: room.appendingPathComponent(job["shot"] as? String ?? "shot.png"), options: .atomic)
        case "type":
            place.typeText(job["text"] as? String ?? "")
        case "swipe":
            switch job["text"] as? String ?? "" {
            case "left": place.swipeLeft()
            case "right": place.swipeRight()
            case "down": place.swipeDown()
            default: place.swipeUp()
            }
        case "point": // 화면의 점을 누르거나(seconds), 누른 채 옮긴다(to)
            guard let at = spot(job["at"], in: place) else { return ["ok": false, "why": "at 이 없다"] }
            if let to = spot(job["to"], in: place) {
                at.press(forDuration: seconds, thenDragTo: to)
            } else if seconds > 0.3 {
                at.press(forDuration: seconds)
            } else {
                at.tap()
            }
        case "find", "tap", "press":
            guard let found = find(job, in: place) else { return ["ok": false, "why": "없다"] }
            let fleeting = job["shot"] != nil // 알림 띠처럼 몇 초 만에 사라지는 것
            var picture: XCUIScreenshot?
            if fleeting { // 찾은 그 자리에서 찍는다(맥에서 찍으면 늦다). 다 내려올 때까지만 기다리고, 파일로 적는 것은 누른 다음에 한다
                RunLoop.current.run(until: Date().addingTimeInterval(0.6))
                picture = XCUIScreen.main.screenshot()
            }
            // 사라지는 것은 그때의 모습(snapshot)을 한 번 읽고 그 자리를 누른다. 사라진 것을 found 로 읽거나 누르면 시험이 떨어져 손이 죽는다
            // (continueAfterFailure 와 상관없다. 12/19 둘째의 17 Pro: 올라가던 띠를 found.tap() 으로 누르다가)
            let seen: any XCUIElementAttributes
            if fleeting {
                guard let still = try? found.snapshot(), !still.frame.isEmpty, still.frame.minX.isFinite, still.frame.minY.isFinite else { return ["ok": false, "why": "사라졌다"] }
                seen = still
            } else {
                seen = found
            }
            var answer = facts(seen)
            let hold = job["do"] as? String == "press"
            if job["do"] as? String != "find" {
                if fleeting {
                    let middle = place.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0)).withOffset(CGVector(dx: seen.frame.midX, dy: seen.frame.midY))
                    if hold { middle.press(forDuration: seconds) } else { middle.tap() }
                } else if found.isHittable {
                    if hold { found.press(forDuration: seconds) } else { found.tap() }
                } else { // 가려졌다고 하는 것은 그 자리를 누른다(시스템 창의 단추가 가끔 그렇다)
                    let middle = found.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
                    if hold { middle.press(forDuration: seconds) } else { middle.tap() }
                    answer["hidden"] = true
                }
            }
            if let name = job["shot"] as? String, let picture = picture {
                try? picture.pngRepresentation.write(to: room.appendingPathComponent(name), options: .atomic)
            }
            return answer
        default:
            return ["ok": false, "why": "모르는 일"]
        }
        return ["ok": true]
    }

    private func application(_ name: String) -> XCUIApplication {
        switch name {
        case "app": return app
        case "home": return home
        default: return XCUIApplication(bundleIdentifier: name)
        }
    }

    private func spot(_ value: Any?, in place: XCUIApplication) -> XCUICoordinate? {
        guard let point = value as? [Double], point.count == 2 else { return nil }
        return place.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0)).withOffset(CGVector(dx: point[0], dy: point[1]))
    }

    private static let kinds: [String: XCUIElement.ElementType] = [
        "button": .button, "text": .staticText, "icon": .icon, "search": .searchField, "field": .textField, "switch": .switch, "cell": .cell,
        "alert": .alert, "link": .link, "image": .image, "web": .webView, "key": .key,
    ]

    private func find(_ job: [String: Any], in place: XCUIApplication) -> XCUIElement? {
        let names = job["names"] as? [String] ?? []
        let kind = Arm.kinds[job["kind"] as? String ?? ""] ?? .any
        let index = job["index"] as? Int ?? 0
        let sign = job["part"] as? Bool == true ? "CONTAINS" : "=="
        let end = Date().addingTimeInterval(job["wait"] as? Double ?? 5)
        repeat {
            let all = place.descendants(matching: kind)
            if names.isEmpty {
                let one = all.element(boundBy: index)
                if one.exists { return one }
            }
            for name in names {
                let one = all.matching(NSPredicate(format: "label \(sign) %@ OR identifier \(sign) %@", name, name)).element(boundBy: index)
                if one.exists { return one }
            }
            RunLoop.current.run(until: Date().addingTimeInterval(0.3))
        } while Date() < end
        return nil
    }

    private func facts(_ element: any XCUIElementAttributes) -> [String: Any] {
        let frame = element.frame
        let sides = [frame.minX, frame.minY, frame.width, frame.height].map { $0.isFinite ? Double($0.rounded()) : -1 }
        return ["ok": true, "label": element.label, "value": element.value as? String ?? "", "frame": sides]
    }
}
