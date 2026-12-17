import Foundation

/// 위젯 네 개의 이름(안드로이드 WidgetUpdater 의 NEXT·TODAY·WEEK·MAP). 시스템이 놓인 위젯을 이 글로 기억하므로 바꾸지 않는다
enum WidgetKind: String {
    case next, today, week, map
}

/// 앱과 위젯이 같이 쓰는 폴더 — 백엔드 update207.
/// 앱 그룹 안의 widgets/ 다. 파일로만 나눈다: UserDefaults 를 나눠 쓰면 개인정보 매니페스트에 까닭(1C8F.1)을 더 적어야 한다.
///   data.json       위젯 자료(app/src/native.js 의 TTW_APP.updateWidgets). 앱이 쓰고 위젯과 폰 알림이 읽는다
///   maps/<이름>.png  동선 지도 그림(WidgetMaps). 앱 화면이 그려서 넘기고 위젯이 보인다. 다시 그릴 수 있어서 백업하지 않는다. 빈 파일은 '그릴 것이 없다'는 뜻이다
///   maps/build.txt   그 그림들을 그린 앱 판
///   maps/new.txt     새 그림을 받았는데 위젯은 아직 다시 그리지 않았다
/// 앱 그룹이 없는 앱(서명하지 않고 지은 것)은 제 폴더를 쓴다. 그때 위젯은 자료를 보지 못한다.
struct WidgetStore {

    static let group = "group.com.ttwizard.app"
    static let shared = WidgetStore(folder: WidgetStore.place())

    let folder: URL

    private static func place() -> URL {
        let files = FileManager.default
        let base = files.containerURL(forSecurityApplicationGroupIdentifier: group)
            ?? files.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? files.temporaryDirectory
        return base.appendingPathComponent("widgets", isDirectory: true)
    }

    // MARK: 위젯 자료

    private var dataFile: URL { folder.appendingPathComponent("data.json") }

    func read() -> WidgetData? {
        guard let data = try? Data(contentsOf: dataFile) else { return nil }
        return WidgetData.parse(String(decoding: data, as: UTF8.self))
    }

    /// 자료를 쓴다. 전과 같으면 쓰지 않고 false
    func write(_ json: String) throws -> Bool {
        let data = Data(json.utf8)
        if let old = try? Data(contentsOf: dataFile), old == data { return false }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try data.write(to: dataFile, options: .atomic)
        return true
    }

    // MARK: 동선 지도 그림

    private var mapFolder: URL { folder.appendingPathComponent("maps", isDirectory: true) }
    private var buildFile: URL { mapFolder.appendingPathComponent("build.txt") }
    private var newFile: URL { mapFolder.appendingPathComponent("new.txt") }

    private func mapFile(_ id: String) -> URL {
        return mapFolder.appendingPathComponent(id + ".png")
    }

    /// 있는 그림의 이름들
    func mapIds() -> [String] {
        let names = (try? FileManager.default.contentsOfDirectory(atPath: mapFolder.path)) ?? []
        return names.filter { $0.hasSuffix(".png") }.map { String($0.dropLast(4)) }.sorted()
    }

    /// 그림을 받을 폴더를 마련한다. 앱 판이 바뀌었으면(지도 자료와 그리는 법이 다를 수 있다) 전 그림을 지운다
    func openMaps(build: String) throws {
        if let old = try? String(contentsOf: buildFile, encoding: .utf8), old == build { return }
        let files = FileManager.default
        try? files.removeItem(at: mapFolder)
        try files.createDirectory(at: mapFolder, withIntermediateDirectories: true)
        var place = mapFolder
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? place.setResourceValues(values)
        try Data(build.utf8).write(to: buildFile, options: .atomic)
    }

    /// png 가 비었으면 '그릴 것이 없다'
    func putMap(_ id: String, _ png: Data) throws {
        try png.write(to: mapFile(id), options: .atomic)
        try Data().write(to: newFile)
    }

    /// 마지막으로 물은 뒤 새 그림을 받았으면 true(위젯을 다시 그릴 때다)
    func takeNewMaps() -> Bool {
        guard FileManager.default.fileExists(atPath: newFile.path) else { return false }
        try? FileManager.default.removeItem(at: newFile)
        return true
    }

    /// keep 에 없는 그림을 지운다
    func keepMaps(_ keep: Set<String>) {
        for id in mapIds() where !keep.contains(id) { try? FileManager.default.removeItem(at: mapFile(id)) }
    }

    enum MapFound: Equatable {
        case picture(URL)
        case nothing // 그날 강의실도 출발 지점도 지도에 없다
        case missing // 아직 그리지 않았다: 앱을 열면 그린다
    }

    /// 그날(key)의 그림. 그 색이 아직 없으면(방금 테마를 바꿨다) 같은 날의 다른 색을 보인다
    func map(_ family: WidgetMaps.Family, _ ink: WidgetMaps.Ink, _ key: String) -> MapFound {
        let ids = mapIds()
        let inks = [ink] + WidgetMaps.Ink.allCases.filter { $0 != ink }
        for i in inks {
            let head = WidgetMaps.prefix(family, i, key)
            guard let id = ids.first(where: { $0.hasPrefix(head) }) else { continue }
            let empty = (try? Data(contentsOf: mapFile(id), options: .mappedIfSafe))?.isEmpty ?? true
            return empty ? .nothing : .picture(mapFile(id))
        }
        return .missing
    }
}
