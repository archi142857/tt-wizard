import SwiftUI

extension Color {
    /// 0xRRGGBB
    init(hex: UInt32) {
        self.init(.sRGB, red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255, opacity: 1)
    }
}

/// 위젯이 쓰는 색 한 벌 — 백엔드 update207.
/// 값은 안드로이드 위젯과 같다: 글과 바탕은 values(-night)/colors.xml 의 widget_*, 칸은 WeekBitmap.java, 점은 widget_mark_*. tests/test_ios.py 가 견준다.
/// 지도 그림의 색은 여기가 아니라 app/src/widget-map.js 에 있다.
struct Ink {

    /// 주간 시간표의 칸 하나: 채움, 과목명, 강의실
    struct Cell {
        let fill: Color
        let name: Color
        let place: Color
    }

    let card: Color // 위젯 바탕
    let text: Color
    let text2: Color
    let text3: Color
    let line: Color // 주간 격자의 시각 줄
    let accent: Color
    let accentWeak: Color // 출발 시각 블록, 오늘 열
    let danger: Color // 지각, 지금 줄
    let band: Color // 머리 띠
    let onBand: Color
    let onBand3: Color
    let itemDots: [Color] // 과목 점·막대: 항목 색 0~7
    let clsDots: [Color] // 전필, 전선, 교양, 그 밖
    let treeDots: [Color] // 크리스마스 트리 자리(WidgetData.tree 의 차례). 다른 한 벌은 비어 있다
    let itemCells: [Cell]
    let clsCells: [Cell]
    let treeCells: [Cell]

    /// words = card, text, text2, text3, line, accent, accentWeak, danger, band, onBand, onBand3.
    /// 칸의 글자색을 주지 않으면 과목명은 text, 강의실은 text2 다
    private init(words: [UInt32], itemDots: [UInt32], clsDots: [UInt32], treeDots: [UInt32] = [],
                 itemCells: [[UInt32]], clsCells: [[UInt32]], treeCells: [[UInt32]] = []) {
        let c = words.map { Color(hex: $0) }
        card = c[0]
        text = c[1]
        text2 = c[2]
        text3 = c[3]
        line = c[4]
        accent = c[5]
        accentWeak = c[6]
        danger = c[7]
        band = c[8]
        onBand = c[9]
        onBand3 = c[10]
        self.itemDots = itemDots.map { Color(hex: $0) }
        self.clsDots = clsDots.map { Color(hex: $0) }
        self.treeDots = treeDots.map { Color(hex: $0) }
        let cells: ([[UInt32]]) -> [Cell] = { rows in
            rows.map { row in
                Cell(fill: Color(hex: row[0]), name: row.count > 1 ? Color(hex: row[1]) : c[1], place: row.count > 2 ? Color(hex: row[2]) : c[2])
            }
        }
        self.itemCells = cells(itemCells)
        self.clsCells = cells(clsCells)
        self.treeCells = cells(treeCells)
    }

    /// 색을 쓰지 않는 한 벌: 글자색 하나의 진하기로만 나눈다
    private init(plain color: Color) {
        let fill = Cell(fill: color.opacity(0.18), name: color, place: color.opacity(0.8))
        card = .clear
        text = color
        text2 = color.opacity(0.8)
        text3 = color.opacity(0.65)
        line = color.opacity(0.2)
        accent = color
        accentWeak = color.opacity(0.14)
        danger = color
        band = .clear
        onBand = color
        onBand3 = color.opacity(0.65)
        itemDots = Array(repeating: color, count: 8)
        clsDots = Array(repeating: color, count: 4)
        treeDots = []
        itemCells = Array(repeating: fill, count: 8)
        clsCells = Array(repeating: fill, count: 4)
        treeCells = []
    }

    static let light = Ink(
        words: [0xFFFFFF, 0x182033, 0x51596A, 0x646C7E, 0xDEE1F7, 0x415FEC, 0xEEF0FF, 0xD8152F, 0xEEF0FF, 0x1D2A78, 0x646C7E],
        itemDots: [0x5C7AD3, 0x1C985A, 0xBE6517, 0x9468C2, 0xA89219, 0xBF5884, 0x0097A1, 0x798090],
        clsDots: [0x4F70FF, 0x0B9C7D, 0xD76C14, 0x828A9D],
        itemCells: [[0xDCE9FF], [0xCBF6D8], [0xFFE0C4], [0xF1E2FF], [0xFBEEB0], [0xFFDCEB], [0xC3F4F7], [0xE6EAF2]],
        clsCells: [[0xEAF0FF], [0xDAF8ED], [0xFFECE1], [0xEDEEF7]])

    static let dark = Ink(
        words: [0x1E2026, 0xE4E6EB, 0xC8CAD2, 0xAFB2BB, 0x2F3138, 0xA2B5FA, 0x282F47, 0xF2908D, 0x16171B, 0xE5E8F0, 0xAFB2BB],
        itemDots: [0x87A2EA, 0x68B986, 0xDA915F, 0xB593DC, 0xB7A54E, 0xDB87A8, 0x35B9C0, 0x9EA5B2],
        clsDots: [0x7993E8, 0x3FAE90, 0xD58042, 0x9498A5],
        itemCells: [[0x364879], [0x175432], [0x6F3D19], [0x574071], [0x554A0B], [0x70384F], [0x065356], [0x454A54]],
        clsCells: [[0x3C4871], [0x125443], [0x684123], [0x454954]])

    /// 크리스마스(12월). 짙은 칸은 흰 과목명과 옅은 같은 색 강의실
    static let xmas = Ink(
        words: [0xFFFFFF, 0x17211B, 0x45524A, 0x525E56, 0xD7E6DC, 0x0D6F44, 0xDEF8E7, 0xD8152F, 0x103924, 0xFFFFFF, 0xBBD1C3],
        itemDots: [0x1C6E47, 0x31A465, 0xBD8900, 0x227A7E, 0x92182E, 0xAA8E54, 0x879B00, 0x878787],
        clsDots: [0x3B9863, 0x4B8BBC, 0xB47D00, 0x878787],
        treeDots: [0xB58A00, 0x879B00, 0x2E9E86, 0x31A465, 0x227A7E, 0x4A6B2A, 0x1C6E47, 0x6B4426],
        itemCells: [[0x1C6E47, 0xFFFFFF, 0xCEE4D6], [0xA1D6B2], [0xF7CD6C], [0x227A7E, 0xFFFFFF, 0xDFFCFD],
                    [0x92182E, 0xFFFFFF, 0xD1B6B6], [0xFBEDD1], [0xD6E69D], [0xD5D4D1]],
        clsCells: [[0x1C6E47, 0xFFFFFF, 0xCEE4D6], [0x235D84, 0xFFFFFF, 0xD7E8F5], [0xF7CD6C], [0xD5D4D1]],
        treeCells: [[0xFAD65A], [0xD6E69D], [0xB5E3D6], [0xA1D6B2], [0x227A7E, 0xFFFFFF, 0xDFFCFD],
                    [0x4A6B2A, 0xFFFFFF, 0xE0EBD3], [0x1C6E47, 0xFFFFFF, 0xCEE4D6], [0x6B4426, 0xFFFFFF, 0xEAD9CA]])

    /// 시스템이 색을 정하는 곳(홈 화면을 색조나 투명으로 꾸몄을 때, 스탠바이의 밤)
    static let plain = Ink(plain: .primary)

    /// 지도 그림과 같은 이름으로
    static func of(_ ink: WidgetMaps.Ink) -> Ink {
        switch ink {
        case .light: return light
        case .dark: return dark
        case .xmas: return xmas
        }
    }

    /// 지금의 테마와 기기의 다크 모드로 고른 한 벌의 이름
    static func name(_ theme: WidgetData.Theme, dark: Bool) -> WidgetMaps.Ink {
        switch theme {
        case .device: return dark ? .dark : .light
        case .light: return .light
        case .dark: return .dark
        case .xmas: return .xmas
        }
    }

    // MARK: 수업의 색

    private static func clsIndex(_ cls: String) -> Int {
        return ["req", "elec", "gen"].firstIndex(of: cls) ?? 3
    }

    /// 과목 점과 막대의 색: 칸 색 설정이 교과구분이면 교과구분, 크리스마스의 과목별이면 트리 자리, 아니면 항목 색
    func dot(_ l: WidgetData.Lesson, byCls: Bool) -> Color {
        if byCls { return clsDots[Ink.clsIndex(l.cls)] }
        if treeDots.indices.contains(l.tree) { return treeDots[l.tree] }
        return itemDots[l.color]
    }

    /// 주간 시간표 칸의 색(고르는 법은 점과 같다)
    func cell(_ l: WidgetData.Lesson, byCls: Bool) -> Cell {
        if byCls { return clsCells[Ink.clsIndex(l.cls)] }
        if treeCells.indices.contains(l.tree) { return treeCells[l.tree] }
        return itemCells[l.color]
    }
}
