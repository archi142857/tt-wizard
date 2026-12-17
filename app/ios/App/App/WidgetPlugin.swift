import Capacitor
import UIKit
import WidgetKit

/// 홈 화면 위젯에 자료와 지도 그림을 넘기는 곳 — 백엔드 update207. 화면은 app/src/native.js 의 TTW_APP.updateWidgets·drawWidgetMaps 로 부른다.
///   update    { data: 위젯 자료 JSON } → 앱 그룹 폴더에 두고 놓인 위젯을 다시 그린다. 안드로이드 WidgetPlugin.java 와 같은 약속이다.
///             깨진 자료는 "BAD_DATA". → { placed: 놓인 위젯 수, changed }. 폰 알림도 이 자료로 다시 예약한다
///   info      → { placed }
///   maps      { map: 지도 자료의 표시 } → { need: [{ id, home, stops, w, h, scale, ink }] } 동선 지도 위젯에 아직 없는 그림들(WidgetMaps). 아이폰에만 있다.
///             앱은 지도를 웹에서 받으므로(update213), 전과 다른 지도를 받았으면 전 그림을 지우고 다시 그리게 한다
///   putMap    { id, data: PNG 의 base64. 그릴 것이 없으면 "" }
///   mapsDone  다 넘겼다: 이제 안 쓰는 그림을 지우고, 새로 온 것이 있으면 동선 지도 위젯을 다시 그린다
/// 위젯은 iOS 17 부터 있다(아래 기기에서는 maps 가 늘 비어 있다). 자료는 기기 밖으로 나가지 않는다.
@objc(WidgetPlugin)
public class WidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WidgetPlugin"
    public let jsName = "TTWWidget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "info", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "maps", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "putMap", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "mapsDone", returnType: CAPPluginReturnPromise)
    ]

    private let store = WidgetStore.shared
    private var background = UIBackgroundTaskIdentifier.invalid

    override public func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(leaving), name: UIApplication.didEnterBackgroundNotification, object: nil)
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    // MARK: 자료

    @objc func update(_ call: CAPPluginCall) {
        guard let json = call.getString("data"), WidgetData.parse(json) != nil else {
            call.reject("bad widget data", "BAD_DATA")
            return
        }
        do {
            let changed = try store.write(json)
            if changed { WidgetCenter.shared.reloadAllTimelines() }
            Notifier.shared.rearm()
            placed { list in call.resolve(["placed": list.count, "changed": changed]) }
        } catch {
            call.reject(error.localizedDescription, "FAILED")
        }
    }

    @objc func info(_ call: CAPPluginCall) {
        placed { list in call.resolve(["placed": list.count]) }
    }

    /// 놓인 위젯들. 물어볼 수 없으면 빈 목록
    private func placed(_ done: @escaping ([WidgetInfo]) -> Void) {
        WidgetCenter.shared.getCurrentConfigurations { result in
            if case .success(let list) = result { done(list) } else { done([]) }
        }
    }

    // MARK: 동선 지도 그림

    @objc func maps(_ call: CAPPluginCall) {
        guard #available(iOS 17.0, *), let data = store.read() else {
            call.resolve(["need": [[String: Any]]()])
            return
        }
        let map = call.getString("map") ?? ""
        placed { list in
            let families = list.filter { $0.kind == WidgetKind.map.rawValue }.map { $0.family == .systemLarge ? WidgetMaps.Family.large : WidgetMaps.Family.medium }
            self.wanted(data, Set(families)) { jobs in
                do {
                    try self.store.openMaps(build: WidgetPlugin.build + " " + map)
                } catch {
                    call.reject(error.localizedDescription, "FAILED")
                    return
                }
                let have = Set(self.store.mapIds())
                let need = jobs.filter { !have.contains($0.id) }.map { job -> [String: Any] in
                    return ["id": job.id, "home": job.home, "stops": job.stops, "w": job.w, "h": job.h, "scale": job.scale, "ink": job.ink.rawValue]
                }
                if need.isEmpty { self.showNewMaps() } // 지난번에 다 받고 mapsDone 전에 앱이 꺼졌다
                call.resolve(["need": need])
            }
        }
    }

    /// 그려 둘 그림들. 화면 크기는 메인 스레드에서 읽는다
    private func wanted(_ data: WidgetData, _ placed: Set<WidgetMaps.Family>, _ done: @escaping ([WidgetMaps.Job]) -> Void) {
        DispatchQueue.main.async {
            let screen = UIScreen.main
            done(WidgetMaps.wanted(data, Moment(Date()), screen: screen.bounds.size, scale: Double(screen.scale), placed: placed))
        }
    }

    @objc func putMap(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), WidgetMaps.valid(id), let text = call.getString("data"), let png = Data(base64Encoded: text) else {
            call.reject("bad map picture", "BAD_DATA")
            return
        }
        do {
            try store.putMap(id, png)
            call.resolve()
        } catch {
            call.reject(error.localizedDescription, "FAILED")
        }
    }

    @objc func mapsDone(_ call: CAPPluginCall) {
        guard let data = store.read() else {
            call.resolve()
            return
        }
        // 놓인 크기를 다 놓였다고 보고 남긴다: 위젯을 잠깐 뺐다 놓아도 그림이 있다
        wanted(data, Set(WidgetMaps.Family.allCases)) { jobs in
            self.store.keepMaps(Set(jobs.map { $0.id }))
            self.showNewMaps()
            self.rest()
            call.resolve()
        }
    }

    private func showNewMaps() {
        if store.takeNewMaps() { WidgetCenter.shared.reloadTimelines(ofKind: WidgetKind.map.rawValue) }
    }

    /// 이 앱의 판과 빌드 번호(판이 바뀌면 지도 그림을 다시 그린다. 그리는 법이 다를 수 있다)
    private static var build: String {
        let info = Bundle.main.infoDictionary ?? [:]
        return "\(info["CFBundleShortVersionString"] as? String ?? "") \(info["CFBundleVersion"] as? String ?? "")"
    }

    // MARK: 앱을 내릴 때

    /// 시간표를 고치고 바로 홈 화면으로 나가면 새 지도를 마저 그릴 시간이 필요하다: 길어야 8초 더 깨어 있는다
    @objc private func leaving() {
        rest()
        let mine = UIApplication.shared.beginBackgroundTask(withName: "widget maps") { [weak self] in self?.rest() }
        background = mine
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak self] in
            if self?.background == mine { self?.rest() }
        }
    }

    /// 이제 잠들어도 된다(메인 스레드에서 부른다)
    private func rest() {
        guard background != .invalid else { return }
        UIApplication.shared.endBackgroundTask(background)
        background = .invalid
    }
}
