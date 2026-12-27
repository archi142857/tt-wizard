import Capacitor
import DeclaredAgeRange
import UIKit

/// 애플이 알려 주는 나이대 — 백엔드 update285. app/src/native.js 의 TTW_APP.tooYoung 이 부른다: 로그인 앞에 매번, 앱을 받아 처음 켰을 때 한 번.
/// 미국 몇 개 주의 법이 앱에 나이대를 묻고 따르게 한다(법무 12/28). 누구에게 물어야 하는지는 애플이 계정과 사는 곳을 보고 답한다. 한국에서 쓰는 사람에게는 아무것도 뜨지 않는다.
/// 받은 나이대는 로그인할 수 있는 나이인지만 보고 여기서 버린다(꼭): 기기에도 서버에도 두지 않고, 기록에 남기지 않고, 화면에도 넘기지 않는다.
/// 권한(App.entitlements)은 애플 개발자 사이트의 앱 아이디에도 켜져 있어야 서명된다(docs/app.md '나이대 확인').
///   due  → { due }    물어야 하는 사람인가. iOS 26.2 보다 옛 기기이거나 애플이 답하지 않으면 false
///   ask  → { young }  로그인할 수 없는 나이인가. 알려 주지 않기로 했거나 받지 못했으면 false
@objc(AgePlugin)
public class AgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AgePlugin"
    public let jsName = "TTWAge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "due", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ask", returnType: CAPPluginReturnPromise)
    ]

    @objc func due(_ call: CAPPluginCall) {
        guard #available(iOS 26.2, *) else {
            call.resolve(["due": false])
            return
        }
        Task {
            let due = try? await AgeRangeService.shared.isEligibleForAgeFeatures
            call.resolve(["due": due ?? false])
        }
    }

    @objc func ask(_ call: CAPPluginCall) {
        guard #available(iOS 26.2, *) else {
            call.resolve(["young": false])
            return
        }
        Task { @MainActor in
            var young = false
            if let screen = self.bridge?.viewController,
               let answer = try? await AgeRangeService.shared.requestAgeRange(ageGates: 13, 16, 18, in: screen),
               case .sharing(let range) = answer {
                young = AgeGate.tooYoung(from: range.lowerBound, to: range.upperBound)
            }
            call.resolve(["young": young])
        }
    }
}
