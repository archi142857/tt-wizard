import CryptoKit
import Foundation

/// 구글 로그인 한 번의 글(OAuth 2.0 PKCE) — 백엔드 update209. 창과 통신은 AuthPlugin 이 하고, 여기는 주소와 글만 만들어서 시험(Tests)이 그대로 부른다.
/// 차례: page 를 시스템의 로그인 창에 열고 → 돌아온 주소에서 answer 가 코드를 꺼내고 → ask 로 토큰을 달라고 한다.
/// 아이폰 앱의 클라이언트에는 비밀값이 없다. 대신 처음에 만든 verifier 를 토큰을 받을 때 보여 준다(코드만 가로채서는 토큰을 받지 못한다)
struct GoogleLogin {
    let clientId: String
    let scheme: String // 구글이 돌아올 주소의 앞: 클라이언트 ID 를 거꾸로 쓴 것(com.googleusercontent.apps.숫자-글자)
    let verifier: String
    let state: String

    enum Answer: Equatable {
        case code(String)
        case closed // 구글 페이지에서 취소했다
        case wrong // 이번 로그인의 답이 아니다
    }

    /// 클라이언트 ID 의 꼴이 아니면 nil
    init?(clientId: String, verifier: String = LoginSecret.random(), state: String = LoginSecret.random()) {
        guard clientId.range(of: "^[0-9]+-[0-9a-z]+\\.apps\\.googleusercontent\\.com$", options: .regularExpression) != nil else { return nil }
        self.clientId = clientId
        self.scheme = "com.googleusercontent.apps.\(clientId.dropLast(".apps.googleusercontent.com".count))"
        self.verifier = verifier
        self.state = state
    }

    var back: String {
        return "\(scheme):/oauth2redirect/google"
    }

    /// 구글에는 이메일만 달라고 한다(이름과 사진은 앱이 쓰지 않는다). 늘 계정을 고르게 한다
    var page: URL? {
        var page = URLComponents(string: "https://accounts.google.com/o/oauth2/v2/auth")
        page?.queryItems = [
            URLQueryItem(name: "client_id", value: clientId),
            URLQueryItem(name: "redirect_uri", value: back),
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "scope", value: "openid email"),
            URLQueryItem(name: "code_challenge", value: LoginSecret.base64Url(LoginSecret.sha256(verifier))),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
            URLQueryItem(name: "state", value: state),
            URLQueryItem(name: "prompt", value: "select_account")
        ]
        return page?.url
    }

    func answer(_ url: URL?) -> Answer {
        guard let url = url, let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems else { return .wrong }
        func value(_ name: String) -> String? {
            return items.first(where: { $0.name == name })?.value
        }
        guard value("state") == state else { return .wrong }
        if value("error") == "access_denied" { return .closed }
        guard let code = value("code"), !code.isEmpty else { return .wrong }
        return .code(code)
    }

    /// 코드를 토큰으로 바꿔 달라는 요청
    func ask(_ code: String) -> URLRequest {
        var ask = URLRequest(url: URL(string: "https://oauth2.googleapis.com/token")!, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        ask.httpMethod = "POST"
        ask.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        ask.httpBody = Data(GoogleLogin.form([
            ("grant_type", "authorization_code"), ("code", code), ("code_verifier", verifier), ("client_id", clientId), ("redirect_uri", back)
        ]).utf8)
        return ask
    }

    static func form(_ pairs: [(String, String)]) -> String {
        let plain = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
        return pairs.map { name, value in
            let safe = value.addingPercentEncoding(withAllowedCharacters: plain) ?? ""
            return "\(name)=\(safe)"
        }.joined(separator: "&")
    }
}

/// 로그인 한 번에 쓰고 버리는 글(구글의 verifier 와 state, 애플의 nonce)
enum LoginSecret {
    /// 짐작할 수 없는 글 43자(32바이트)
    static func random() -> String {
        return SymmetricKey(size: .bits256).withUnsafeBytes { base64Url(Data($0)) }
    }

    static func sha256(_ text: String) -> Data {
        return Data(SHA256.hash(data: Data(text.utf8)))
    }

    static func hex(_ data: Data) -> String {
        return data.map { String(format: "%02x", $0) }.joined()
    }

    static func base64Url(_ data: Data) -> String {
        return data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}
