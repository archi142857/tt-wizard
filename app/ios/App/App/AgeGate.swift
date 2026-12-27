/// 애플이 알려 준 나이대가 이 앱에서 로그인할 수 있는 나이에 못 미치는가 — 백엔드 update285. 묻는 것은 AgePlugin.swift 다
enum AgeGate {
    /// 가장 낮은 나이가 비어 있으면 13세 미만이다(앱이 묻는 나이 가운데 가장 낮은 것이 13). 애플은 지역에 따라 앱이 물은 것과 다른 나이대로 답할 수 있어서
    /// 가장 높은 나이도 본다: 13세까지인 나이대에 든 사람도 만 14세가 안 된다
    static func tooYoung(from lower: Int?, to upper: Int?) -> Bool {
        return lower == nil || (upper ?? .max) <= 13
    }
}
