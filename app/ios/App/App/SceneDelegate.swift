import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = MainViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
        // 꺼져 있던 앱을 알림을 눌러 켰다: 화면(과 플러그인)은 위에서 만들어졌다
        if let response = connectionOptions.notificationResponse { Notifier.shared.open(response) }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

/// 앱 화면(웹뷰). 디자인 규칙 '스토어 출시':
/// - 가장자리 스와이프로 뒤로 가기(웹 방문 기록 = 화면 이동, popstate)
/// - 첫 화면을 그리기 전 바탕을 런치 화면과 같은 색(LaunchBackground, 라이트·다크)으로 둬서 흰 화면이 번쩍이지 않게
/// - 이 앱 안의 플러그인을 등록한다(TTWImage 시간표 이미지 공유·저장, TTWShell 링크 공유·설정 열기, TTWWidget 홈 화면 위젯, TTWNotify 폰 알림, TTWAuth 로그인, TTWKeep 화면의 기록 사본, TTWAge 나이대. 웹 화면이 뜨기 전)
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(ImagePlugin())
        bridge?.registerPluginInstance(ShellPlugin())
        bridge?.registerPluginInstance(WidgetPlugin())
        bridge?.registerPluginInstance(NotifyPlugin())
        bridge?.registerPluginInstance(AuthPlugin())
        bridge?.registerPluginInstance(KeepPlugin())
        bridge?.registerPluginInstance(AgePlugin())
        let background = UIColor(named: "LaunchBackground")
        view.backgroundColor = background
        webView?.isOpaque = false
        webView?.backgroundColor = background
        webView?.scrollView.backgroundColor = background
        webView?.allowsBackForwardNavigationGestures = true
    }
}
