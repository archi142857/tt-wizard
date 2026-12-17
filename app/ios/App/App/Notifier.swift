import BackgroundTasks
import Capacitor
import UIKit
import UserNotifications

/// 폰 알림 — 백엔드 update207. 안드로이드 Notifier.java 와 같은 두 가지이고, 서버 없이 기기 안에서만 알린다(알림 서버·토큰 없음).
///   수업 알림(처음에는 꺼짐): 대표 시간표 수업의 출발 시각. 무엇을 언제 알릴지는 ClassAlerts
///   편람 알림(처음부터 켜짐): 새 학기 수강편람, 담은 과목의 시간·강의실 바뀜. 무엇을 알릴지는 BookNews
/// 이용이 제한된 본인에게는 시스템이 깨워서 편람을 볼 때 하루 한 번 같이 보고 알린다(계정 알림, LimitNews, update219).
/// 안드로이드와 다른 것은 거는 방법이다:
///   수업 알림은 앞으로의 것을 미리 예약한다(시각에 맞춰 온다). 앱을 켤 때, 앱으로 돌아올 때, 위젯 자료나 설정이 바뀔 때, 날이나 시간대가 바뀔 때, 시스템이 앱을 뒤에서 깨울 때 다시 채운다.
///   편람 알림은 앱으로 돌아올 때와 시스템이 깨울 때(아침 8시나 저녁 6시 반 뒤, 때는 시스템이 정한다) 웹 자료 data/notify.json 을 받아 본다. 밤 10시~아침 8시에는 받지 않는다.
/// 잠금 화면에서 내용을 숨긴 사람에게는 과목 이름 대신 '곧 출발 시각', '수강편람 소식', '계정 소식'만 보인다.
/// 켜고 끈 값과 고른 시각은 이 기기(UserDefaults)에만 둔다.
final class Notifier: NSObject, NotificationHandlerProtocol {

    static let shared = Notifier()

    /// Info.plist 의 BGTaskSchedulerPermittedIdentifiers 에도 있다
    static let refreshTask = "com.ttwizard.app.refresh"

    private static let classGroup = "class"
    private static let bookGroup = "book"
    private static let accountGroup = "account"
    private static let newsUrl = "https://archi142857.github.io/tt-wizard/data/notify.json"
    private static let maxBytes = 512 * 1024

    private enum Key {
        static let classOn = "notify.classOn"
        static let lead = "notify.lead"
        static let bookOn = "notify.bookOn"
        static let bookSeen = "notify.bookSeen" // 마지막으로 본 바뀜 id
        static let bookTerms = "notify.bookTerms" // 본 학기들. 없으면 아직 처음
        static let bookLast = "notify.bookLast" // 마지막으로 받아 본 때
    }

    private let center = UNUserNotificationCenter.current()
    private let saved = UserDefaults.standard
    private let queue = DispatchQueue(label: "com.ttwizard.app.notify")
    private var turn = 0 // 다시 예약하기의 차례. 뒤에 온 것이 있으면 앞의 것은 그만둔다(queue 에서만 쓴다)
    private var opened = "" // 마지막으로 연 알림(같은 누름이 두 길로 온다)

    // MARK: 설정

    var classOn: Bool { saved.bool(forKey: Key.classOn) }

    var lead: Int { ClassAlerts.lead(saved.object(forKey: Key.lead) as? Int ?? ClassAlerts.defaultLead) }

    var bookOn: Bool { saved.object(forKey: Key.bookOn) as? Bool ?? true }

    /// 화면이 바꾼 값(nil 은 그대로)
    func set(classOn: Bool?, lead: Int?, bookOn: Bool?) {
        if let on = classOn { saved.set(on, forKey: Key.classOn) }
        if let minutes = lead { saved.set(ClassAlerts.lead(minutes), forKey: Key.lead) }
        if let on = bookOn {
            if !on { // 다시 켜면 그때부터 본다
                saved.removeObject(forKey: Key.bookSeen)
                saved.removeObject(forKey: Key.bookTerms)
                saved.removeObject(forKey: Key.bookLast)
            }
            saved.set(on, forKey: Key.bookOn)
        }
    }

    /// "granted" | "denied"(거절했거나 폰 설정에서 이 앱 알림을 껐다) | "prompt"(아직 묻지 않았다)
    func permission(_ done: @escaping (String) -> Void) {
        center.getNotificationSettings { settings in
            switch settings.authorizationStatus {
            case .notDetermined: done("prompt")
            case .denied: done("denied")
            default: done("granted")
            }
        }
    }

    /// 아직 묻지 않았으면 폰이 묻는다
    func ask(_ done: @escaping () -> Void) {
        center.requestAuthorization(options: [.alert, .sound]) { _, _ in done() }
    }

    // MARK: 시작

    /// 앱이 켜질 때 한 번(AppDelegate 의 didFinishLaunching 이 끝나기 전. 뒤에서 깨우는 일은 그 전에만 등록된다)
    func start() {
        center.setNotificationCategories([
            UNNotificationCategory(identifier: Notifier.classGroup, actions: [], intentIdentifiers: [], hiddenPreviewsBodyPlaceholder: "곧 출발 시각", options: []),
            UNNotificationCategory(identifier: Notifier.bookGroup, actions: [], intentIdentifiers: [], hiddenPreviewsBodyPlaceholder: "수강편람 소식", options: []),
            UNNotificationCategory(identifier: Notifier.accountGroup, actions: [], intentIdentifiers: [], hiddenPreviewsBodyPlaceholder: "계정 소식", options: [])
        ])
        BGTaskScheduler.shared.register(forTaskWithIdentifier: Notifier.refreshTask, using: nil) { task in
            self.refresh(task)
        }
        let posts = NotificationCenter.default
        posts.addObserver(self, selector: #selector(catchUp), name: UIApplication.didBecomeActiveNotification, object: nil)
        posts.addObserver(self, selector: #selector(catchUp), name: UIApplication.significantTimeChangeNotification, object: nil)
        posts.addObserver(self, selector: #selector(askRefresh), name: UIApplication.didEnterBackgroundNotification, object: nil)
    }

    /// 밀린 것을 한다: 수업 알림을 다시 예약하고 편람을 볼 때가 됐으면 본다
    @objc func catchUp() {
        rearm()
        checkBook {}
    }

    // MARK: 수업 알림

    /// 앞으로의 수업 알림을 다시 예약한다(껐거나 알림이 막혔으면 거둔다)
    func rearm(_ done: @escaping () -> Void = {}) {
        queue.async {
            self.turn += 1
            let mine = self.turn
            self.permission { permission in
                self.queue.async {
                    guard mine == self.turn else {
                        done()
                        return
                    }
                    var alerts: [ClassAlerts.Alert] = []
                    if permission == "granted" && self.classOn, let data = WidgetStore.shared.read() {
                        alerts = ClassAlerts.upcoming(data, self.lead, Moment(Date()))
                    }
                    self.place(alerts, mine, done)
                }
            }
        }
    }

    /// 예약된 것 가운데 없어진 것을 거두고 새것을 넣는다(이름이 같으면 바뀐다)
    private func place(_ alerts: [ClassAlerts.Alert], _ mine: Int, _ done: @escaping () -> Void) {
        center.getPendingNotificationRequests { pending in
            self.queue.async {
                guard mine == self.turn else {
                    done()
                    return
                }
                let keep = Set(alerts.map { $0.id })
                let stale = pending.map { $0.identifier }.filter { $0.hasPrefix(Notifier.classGroup + ":") && !keep.contains($0) }
                self.center.removePendingNotificationRequests(withIdentifiers: stale)
                let calendar = Moment.device
                for a in alerts {
                    var at = calendar.dateComponents([.year, .month, .day, .hour, .minute], from: a.at)
                    at.calendar = calendar // 없으면 기기의 달력으로 읽는다: 불교력이나 일본력을 쓰는 폰에서는 2026년이 지난 해가 되어 알림이 안 온다
                    let trigger = UNCalendarNotificationTrigger(dateMatching: at, repeats: false)
                    self.center.add(UNNotificationRequest(identifier: a.id, content: self.content(Notifier.classGroup, a.title, a.text, a.url), trigger: trigger))
                }
                done()
            }
        }
    }

    private func content(_ group: String, _ title: String, _ text: String, _ url: String) -> UNNotificationContent {
        let c = UNMutableNotificationContent()
        c.title = title
        c.body = text
        c.sound = .default
        c.categoryIdentifier = group
        c.threadIdentifier = group
        c.userInfo = ["url": url]
        return c
    }

    // MARK: 편람 알림

    /// 편람을 볼 때가 됐으면 받아 보고 알린다: 켜져 있고, 알림이 되고, 밤이 아니고, 마지막으로 본 지 세 시간이 넘었다(처음이면 바로, 실패했으면 30분 뒤)
    func checkBook(_ done: @escaping () -> Void) {
        permission { permission in
            self.queue.async {
                let terms = self.saved.stringArray(forKey: Key.bookTerms)
                let last = Date(timeIntervalSince1970: self.saved.double(forKey: Key.bookLast))
                let wait: TimeInterval = terms == nil ? 30 * 60 : 3 * 3600
                let since = Date().timeIntervalSince(last)
                let due = since >= wait || since < 0 // 기기 시각이 뒤로 갔다
                guard self.bookOn, permission == "granted", due, terms == nil || !BookNews.quiet(Moment(Date())) else {
                    done()
                    return
                }
                self.saved.set(Date().timeIntervalSince1970, forKey: Key.bookLast)
                self.fetch { json in
                    self.queue.async {
                        if let json = json, self.bookOn { self.tell(json) }
                        done()
                    }
                }
            }
        }
    }

    private func tell(_ json: String) {
        let watches = BookNews.watches(WidgetStore.shared.read())
        let seen = saved.string(forKey: Key.bookSeen)
        guard let result = BookNews.check(json, watches, seen: seen, terms: saved.stringArray(forKey: Key.bookTerms)) else { return }
        for n in result.notes {
            center.add(UNNotificationRequest(identifier: n.id, content: content(Notifier.bookGroup, n.title, n.text, n.url), trigger: nil))
        }
        saved.set(result.seen, forKey: Key.bookSeen)
        saved.set(result.terms, forKey: Key.bookTerms)
    }

    /// 공개 자료 하나를 받는다(15초, 512 KB 까지). 못 받으면 nil
    private func fetch(_ done: @escaping (String?) -> Void) {
        guard let url = URL(string: Notifier.newsUrl) else {
            done(nil)
            return
        }
        var ask = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        ask.setValue("application/json", forHTTPHeaderField: "Accept")
        let session = URLSession(configuration: .ephemeral)
        session.dataTask(with: ask) { data, answer, _ in
            let ok = (answer as? HTTPURLResponse)?.statusCode == 200
            if ok, let data = data, data.count <= Notifier.maxBytes { done(String(decoding: data, as: UTF8.self)) } else { done(nil) }
        }.resume()
        session.finishTasksAndInvalidate()
    }

    // MARK: 계정 알림

    /// 맡아 둔 계정(LimitNews.Watch). 로그인 토큰이 들어 있어 앱 그룹이 아니라 이 앱만 읽는 폴더에 두고 백업하지 않는다. 폰을 켜고 한 번 잠금을 푼 다음부터 읽힌다
    private static let watchFile: URL = {
        let files = FileManager.default
        return (files.urls(for: .applicationSupportDirectory, in: .userDomainMask).first ?? files.temporaryDirectory).appendingPathComponent("limit.json")
    }()

    /// 맡아 둔 것. 없거나 깨졌으면 nil(queue 에서만)
    private func watched() -> LimitNews.Watch? {
        guard let data = try? Data(contentsOf: Notifier.watchFile) else { return nil }
        return try? JSONDecoder().decode(LimitNews.Watch.self, from: data)
    }

    /// nil 이면 지운다(queue 에서만). 적지 못하면 폰 알림만 안 온다: 앱을 켜면 앱이 알린다
    private func keep(_ w: LimitNews.Watch?) {
        let files = FileManager.default
        var file = Notifier.watchFile
        guard let w = w, let data = try? JSONEncoder().encode(w) else {
            try? files.removeItem(at: file)
            return
        }
        try? files.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? file.setResourceValues(values)
    }

    /// 화면이 로그인한 계정을 맡긴다(NotifyPlugin.limitWatch). 빠진 칸이 있으면(로그아웃) 맡아 둔 것을 지운다
    func limitWatch(uid: String?, token: String?, key: String?, project: String?) {
        queue.async {
            let old = self.watched()
            let new = LimitNews.watch(uid: uid, token: token, key: key, project: project, old: old)
            if new == nil || new != old { self.keep(new) }
        }
    }

    /// 앱이 at(ms)에 걸린 제한을 보여 줬다: 폰 알림으로는 알리지 않는다
    func limitSeen(_ at: Int) {
        queue.async {
            guard var w = self.watched(), at > w.seen else { return }
            w.seen = at
            self.keep(w)
        }
    }

    /// 폰 알림으로 마지막에 알린 때(ms). 없으면 0
    func limitTold(_ done: @escaping (Int) -> Void) {
        queue.async { done(self.watched()?.told ?? 0) }
    }

    /// 본인의 이용 제한을 묻고 알린다: 로그인했고, 편람 알림이 켜져 있고, 알림이 되는 사람의 것만. 앱을 연 사람에게는 앱이 알리므로 시스템이 깨웠을 때만 본다
    private func checkLimit(_ done: @escaping () -> Void) {
        permission { permission in
            self.queue.async {
                let now = Moment(Date())
                guard self.bookOn, permission == "granted", !BookNews.quiet(now), let w = self.watched(), LimitNews.due(w, now) else {
                    done()
                    return
                }
                Task {
                    let result = await LimitNews.look(w, now, self.query)
                    self.queue.async {
                        if let r = result, self.watched() == w { // 묻는 사이에 로그아웃했거나 앱을 열었으면 그만둔다
                            self.keep(r.keep)
                            if let n = r.note {
                                self.center.add(UNNotificationRequest(identifier: n.id, content: self.content(Notifier.accountGroup, n.title, n.text, LimitNews.openUrl), trigger: nil))
                            }
                        }
                        done()
                    }
                }
            }
        }
    }

    /// 서버에 한 번 묻는다(15초, 512 KB 까지). bearer 는 로그인 증명, form 은 보낼 글
    private func query(_ address: String, _ bearer: String?, _ form: String?) async throws -> LimitNews.Reply {
        guard let url = URL(string: address) else { throw URLError(.badURL) }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let bearer = bearer { request.setValue("Bearer " + bearer, forHTTPHeaderField: "Authorization") }
        if let form = form {
            request.httpMethod = "POST"
            request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
            request.httpBody = Data(form.utf8)
        }
        let session = URLSession(configuration: .ephemeral)
        defer { session.finishTasksAndInvalidate() }
        let (data, answer) = try await session.data(for: request)
        guard let status = (answer as? HTTPURLResponse)?.statusCode, data.count <= Notifier.maxBytes else { throw URLError(.badServerResponse) }
        return LimitNews.Reply(status: status, body: String(decoding: data, as: UTF8.self))
    }

    // MARK: 시스템이 뒤에서 깨울 때

    /// 다음에 깨워 달라고 한다. 둘 다 껐으면 거둔다
    @objc func askRefresh() {
        let scheduler = BGTaskScheduler.shared
        guard classOn || bookOn else {
            scheduler.cancel(taskRequestWithIdentifier: Notifier.refreshTask)
            return
        }
        let last = Date(timeIntervalSince1970: saved.double(forKey: Key.bookLast))
        let request = BGAppRefreshTaskRequest(identifier: Notifier.refreshTask)
        request.earliestBeginDate = BookNews.nextCheck(Moment(Date()), last: last, seenBefore: saved.stringArray(forKey: Key.bookTerms) != nil)
        try? scheduler.submit(request)
    }

    private func refresh(_ task: BGTask) {
        askRefresh()
        let lock = NSLock()
        var over = false
        let finish: (Bool) -> Void = { ok in
            lock.lock()
            let first = !over
            over = true
            lock.unlock()
            if first { task.setTaskCompleted(success: ok) }
        }
        task.expirationHandler = { finish(false) }
        rearm { self.checkBook { self.checkLimit { finish(true) } } }
    }

    // MARK: 알림을 눌렀을 때

    /// 앱을 쓰고 있을 때 온 알림도 보인다(안드로이드와 같다)
    func willPresent(notification: UNNotification) -> UNNotificationPresentationOptions {
        return [.banner, .list, .sound]
    }

    func didReceive(response: UNNotificationResponse) {
        open(response)
    }

    /// 알림에 적힌 주소를 앱이 연다(위젯, 링크와 같은 길: native.js 의 launchUrl·ttw:open-url).
    /// 앱이 꺼져 있었으면 SceneDelegate 도 같은 누름을 넘기므로 한 번만 연다
    func open(_ response: UNNotificationResponse) {
        guard response.actionIdentifier == UNNotificationDefaultActionIdentifier,
              let text = response.notification.request.content.userInfo["url"] as? String, let url = URL(string: text) else { return }
        let id = "\(response.notification.request.identifier) \(response.notification.date.timeIntervalSince1970)"
        DispatchQueue.main.async {
            guard self.opened != id else { return }
            self.opened = id
            _ = ApplicationDelegateProxy.shared.application(UIApplication.shared, open: url, options: [:])
        }
    }
}
