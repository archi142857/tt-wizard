import AuthenticationServices
import Capacitor
import UIKit

/// 앱 안 로그인 — 백엔드 update209. 안드로이드 AuthPlugin.java 와 같은 이름(TTWAuth)이고, web/js/account.js 가 app/src/native.js 의 TTW_APP 으로 부른다.
/// 받은 토큰으로 account.js 가 Firebase 에 들어간다. 토큰과 비밀번호를 앱에 저장하지 않는다.
///   signIn       { clientId }(Firebase 프로젝트의 iOS 클라이언트 ID, 배포 때 firebase-config.js 의 googleIosClientId)
///                → { idToken } · 사용자가 닫으면 { cancelled: true } · 실패는 NO_CONFIG(클라이언트 ID 없음)·OFFLINE·FAILED
///                구글은 앱 안 웹뷰의 로그인을 막는다. 그래서 시스템의 로그인 창(ASWebAuthenticationSession)으로 구글 페이지를 열고,
///                돌아온 코드를 토큰으로 바꾼다(GoogleLogin.swift). 구글 SDK 는 넣지 않는다
///   signInApple  → { idToken, nonce, code } · 닫으면 { cancelled: true } · 실패는 FAILED
///                아이폰의 Apple 로그인 창. 이름도 이메일도 달라고 하지 않는다: 이메일을 받으면 Firebase 가 이메일이 같은 구글 계정과 합치고,
///                학교 구글 계정은 그 구글 로그인을 잃는다(account.js 의 apple). nonce 는 토큰이 이번 요청의 것인지 Firebase 가 보는 데,
///                code 는 계정을 지울 때 애플과의 연결을 끊는 데 쓴다(5분 동안만 쓸 수 있다)
///   appleState   { user }(애플이 준 사용자 번호) → { cut }: 아이폰 설정에서 이 앱과의 연결을 끊었나. 모르면 false
///   signOut      할 것이 없다(구글 창은 늘 계정을 고르게 한다)
@objc(AuthPlugin)
public class AuthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AuthPlugin"
    public let jsName = "TTWAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "signIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signInApple", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "appleState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "signOut", returnType: CAPPluginReturnPromise)
    ]

    private var googleWindow: ASWebAuthenticationSession? // 창이 떠 있는 동안 들고 있는다
    private var appleCall: CAPPluginCall?
    private var appleNonce = ""

    @objc func signIn(_ call: CAPPluginCall) {
        guard let login = GoogleLogin(clientId: call.getString("clientId") ?? ""), let page = login.page else {
            call.reject("no google client id", "NO_CONFIG")
            return
        }
        DispatchQueue.main.async {
            guard self.googleWindow == nil else {
                call.reject("already open", "FAILED")
                return
            }
            let window = ASWebAuthenticationSession(url: page, callbackURLScheme: login.scheme) { url, error in
                self.googleWindow = nil
                if let error = error {
                    let closed = (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin
                    if closed { call.resolve(["cancelled": true]) } else { call.reject(error.localizedDescription, "FAILED") }
                    return
                }
                switch login.answer(url) {
                case .code(let code): self.exchange(login.ask(code), call)
                case .closed: call.resolve(["cancelled": true])
                case .wrong: call.reject("bad answer", "FAILED")
                }
            }
            window.presentationContextProvider = self
            self.googleWindow = window
            if !window.start() {
                self.googleWindow = nil
                call.reject("window not opened", "FAILED")
            }
        }
    }

    private func exchange(_ ask: URLRequest, _ call: CAPPluginCall) {
        let session = URLSession(configuration: .ephemeral)
        session.dataTask(with: ask) { data, _, error in
            if error != nil {
                call.reject("no answer from google", "OFFLINE")
                return
            }
            let json = data.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]
            guard let token = json?["id_token"] as? String, !token.isEmpty else {
                let why = json?["error"] as? String // 오류 이름만 있다(invalid_grant 같은 것)
                call.reject(why ?? "no id token", "FAILED")
                return
            }
            call.resolve(["idToken": token])
        }.resume()
        session.finishTasksAndInvalidate()
    }

    @objc func signInApple(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.appleCall == nil else {
                call.reject("already open", "FAILED")
                return
            }
            self.appleCall = call
            self.appleNonce = LoginSecret.random()
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = []
            request.nonce = LoginSecret.hex(LoginSecret.sha256(self.appleNonce))
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    @objc func appleState(_ call: CAPPluginCall) {
        ASAuthorizationAppleIDProvider().getCredentialState(forUserID: call.getString("user") ?? "") { state, error in
            // 못 알아본 때(연결 없음)의 state 는 믿지 않는다: revoked 의 값이 0 이라 빈 답도 끊긴 것으로 보인다
            call.resolve(["cut": error == nil && state == .revoked])
        }
    }

    @objc func signOut(_ call: CAPPluginCall) {
        call.resolve()
    }
}

extension AuthPlugin: ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding, ASWebAuthenticationPresentationContextProviding {

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        let call = appleCall
        appleCall = nil
        guard let got = authorization.credential as? ASAuthorizationAppleIDCredential, let token = got.identityToken else {
            call?.reject("no apple token", "FAILED")
            return
        }
        let code = got.authorizationCode.map { String(decoding: $0, as: UTF8.self) } ?? ""
        call?.resolve(["idToken": String(decoding: token, as: UTF8.self), "nonce": appleNonce, "code": code])
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        let call = appleCall
        appleCall = nil
        if (error as? ASAuthorizationError)?.code == .canceled {
            call?.resolve(["cancelled": true])
        } else {
            call?.reject(error.localizedDescription, "FAILED")
        }
    }

    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }
}
