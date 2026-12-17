import Capacitor
import UIKit

/// 폰 알림 설정 — 백엔드 update207. 안드로이드 NotifyPlugin.java 와 같은 이름(TTWNotify)·같은 약속이고, 화면은 app/src/native.js 의 TTW_APP.notify 로 부른다.
///   state    → { permission: "granted"|"denied"|"prompt", classOn, lead, bookOn, channels: { class, book } }
///            아이폰에는 알림 종류마다 끄는 설정이 없어서 channels 는 늘 켜짐이다
///   request  아직 묻지 않았으면 폰이 알림 권한을 묻는다(부르는 때는 화면이 정한다) → state
///   settings 폰의 이 앱 알림 설정을 연다
///   update   { classOn?, lead?, bookOn? } 준 값만 바꾸고 알림을 다시 예약한다 → state
///   limitWatch { uid, token, key, project } 로그인한 계정을 맡는다. 이용 제한을 앱이 꺼져 있을 때도 알리려고(LimitNews, update219). 빈 값이면 맡은 것을 지운다
///   limitSeen  { at } 앱에서 본 제한(걸린 때, ms) · limitTold → { at } 폰 알림으로 마지막에 알린 때
/// 알림을 눌렀을 때 여는 일은 Notifier 가 한다.
@objc(NotifyPlugin)
public class NotifyPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NotifyPlugin"
    public let jsName = "TTWNotify"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "state", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "settings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "limitWatch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "limitSeen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "limitTold", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        bridge?.notificationRouter.localNotificationHandler = Notifier.shared
    }

    @objc func state(_ call: CAPPluginCall) {
        answer(call)
    }

    @objc func request(_ call: CAPPluginCall) {
        Notifier.shared.ask {
            Notifier.shared.catchUp()
            self.answer(call)
        }
    }

    @objc func settings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            var address = UIApplication.openSettingsURLString
            if #available(iOS 16.0, *) { address = UIApplication.openNotificationSettingsURLString }
            guard let url = URL(string: address) else {
                call.reject("settings not opened", "FAILED")
                return
            }
            UIApplication.shared.open(url, options: [:]) { opened in
                if opened { call.resolve() } else { call.reject("settings not opened", "FAILED") }
            }
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        Notifier.shared.set(classOn: call.getBool("classOn"), lead: call.getInt("lead"), bookOn: call.getBool("bookOn"))
        Notifier.shared.catchUp()
        answer(call)
    }

    @objc func limitWatch(_ call: CAPPluginCall) {
        Notifier.shared.limitWatch(uid: call.getString("uid"), token: call.getString("token"), key: call.getString("key"), project: call.getString("project"))
        call.resolve()
    }

    @objc func limitSeen(_ call: CAPPluginCall) {
        Notifier.shared.limitSeen(Int(call.getDouble("at") ?? 0))
        call.resolve()
    }

    @objc func limitTold(_ call: CAPPluginCall) {
        Notifier.shared.limitTold { at in call.resolve(["at": at]) }
    }

    private func answer(_ call: CAPPluginCall) {
        let notifier = Notifier.shared
        notifier.permission { permission in
            call.resolve([
                "permission": permission,
                "classOn": notifier.classOn,
                "lead": notifier.lead,
                "bookOn": notifier.bookOn,
                "channels": ["class": true, "book": true]
            ])
        }
    }
}
