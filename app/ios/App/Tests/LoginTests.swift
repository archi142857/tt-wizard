import Foundation
import XCTest

/// 구글 로그인의 글(GoogleLogin) — 백엔드 update209. 창을 띄우고 토큰을 받는 것은 폰에서만 볼 수 있다(docs/app.md '폰에서 볼 것')
final class LoginTests: XCTestCase {
    private let clientId = "123456-abc9.apps.googleusercontent.com"

    private func sample() throws -> GoogleLogin {
        return try XCTUnwrap(GoogleLogin(clientId: clientId, verifier: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk", state: "S1"))
    }

    func testOnlyRealClientIds() throws {
        XCTAssertEqual(try sample().scheme, "com.googleusercontent.apps.123456-abc9")
        for wrong in ["", "abc", "123456.apps.googleusercontent.com", "x" + clientId, clientId + "x", "123456-abc9.apps.googleusercontent.com.example"] {
            XCTAssertNil(GoogleLogin(clientId: wrong), wrong)
        }
    }

    /// 확인 글(challenge)은 RFC 7636 부록 B 의 보기와 같아야 한다
    func testPage() throws {
        let login = try sample()
        let page = try XCTUnwrap(login.page)
        XCTAssertTrue(page.absoluteString.hasPrefix("https://accounts.google.com/o/oauth2/v2/auth?client_id=123456-abc9.apps.googleusercontent.com&"))
        let items = try XCTUnwrap(URLComponents(url: page, resolvingAgainstBaseURL: false)?.queryItems)
        var query: [String: String] = [:]
        for item in items { query[item.name] = item.value }
        XCTAssertEqual(query, [
            "client_id": clientId, "redirect_uri": "com.googleusercontent.apps.123456-abc9:/oauth2redirect/google", "response_type": "code",
            "scope": "openid email", "code_challenge": "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", "code_challenge_method": "S256",
            "state": "S1", "prompt": "select_account"
        ])
    }

    func testAnswer() throws {
        let login = try sample()
        func answer(_ query: String) -> GoogleLogin.Answer {
            return login.answer(URL(string: "com.googleusercontent.apps.123456-abc9:/oauth2redirect/google" + query))
        }
        XCTAssertEqual(answer("?state=S1&code=4%2F0AbC&scope=email%20openid"), .code("4/0AbC"))
        XCTAssertEqual(answer("?error=access_denied&state=S1"), .closed)
        for query in ["", "?code=4%2F0AbC", "?state=S2&code=4%2F0AbC", "?state=S1", "?state=S1&code=", "?error=access_denied"] {
            XCTAssertEqual(answer(query), .wrong, query)
        }
        XCTAssertEqual(login.answer(nil), .wrong)
    }

    func testAsk() throws {
        let ask = try sample().ask("4/0AbC+x")
        XCTAssertEqual(ask.url?.absoluteString, "https://oauth2.googleapis.com/token")
        XCTAssertEqual(ask.httpMethod, "POST")
        let body = String(decoding: try XCTUnwrap(ask.httpBody), as: UTF8.self)
        XCTAssertEqual(body, "grant_type=authorization_code&code=4%2F0AbC%2Bx&code_verifier=dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
            + "&client_id=123456-abc9.apps.googleusercontent.com&redirect_uri=com.googleusercontent.apps.123456-abc9%3A%2Foauth2redirect%2Fgoogle")
    }

    func testSecrets() {
        XCTAssertEqual(LoginSecret.hex(LoginSecret.sha256("abc")), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
        let some = Set((0..<20).map { _ in LoginSecret.random() })
        XCTAssertEqual(some.count, 20)
        for one in some { XCTAssertNotNil(one.range(of: "^[0-9A-Za-z_-]{43}$", options: .regularExpression), one) }
    }
}
