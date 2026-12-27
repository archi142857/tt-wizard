import XCTest

/// 나이대의 답을 읽는 것(AgeGate) — 백엔드 update285. 묻는 창은 미국 계정이 있어야 뜨고, 애플의 시험 환경(Sandbox)에서만 흉내 낼 수 있다(docs/app.md '나이대 확인')
final class AgeTests: XCTestCase {
    func testBounds() {
        XCTAssertTrue(AgeGate.tooYoung(from: nil, to: 12)) // 13세 미만
        XCTAssertTrue(AgeGate.tooYoung(from: nil, to: nil))
        XCTAssertTrue(AgeGate.tooYoung(from: 12, to: 13)) // 애플이 제 나이대로 답했다
        XCTAssertFalse(AgeGate.tooYoung(from: 13, to: 15))
        XCTAssertFalse(AgeGate.tooYoung(from: 16, to: 17))
        XCTAssertFalse(AgeGate.tooYoung(from: 18, to: nil))
    }
}
