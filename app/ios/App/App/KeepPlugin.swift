import Capacitor
import Foundation

/// 화면의 기록(localStorage 의 'ttw.' 열쇠들)을 앱 폴더의 파일에 한 벌 더 두는 곳 — 백엔드 update265. app/src/native.js 가 스스로 부른다('기기에 둔 값의 사본').
///   write { data: 글 }  파일을 통째로 바꾼다. 다 적은 다음 바꿔 넣으므로 적다가 꺼져도 앞의 것이 남는다
///   read                → { data } 적어 둔 글. 없으면 빈 글. 있는데 못 읽으면 "FAILED": 없다고 하면 화면이 빈 기록으로 덮는다
/// 기기 밖으로 보내지 않는다. 웹뷰의 저장 공간처럼 기기 백업에 들어가고 앱을 지우면 같이 지워진다.
@objc(KeepPlugin)
public class KeepPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KeepPlugin"
    public let jsName = "TTWKeep"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise)
    ]

    private static let file: URL = {
        let files = FileManager.default
        return (files.urls(for: .applicationSupportDirectory, in: .userDomainMask).first ?? files.temporaryDirectory).appendingPathComponent("kept.json")
    }()

    @objc func write(_ call: CAPPluginCall) {
        guard let text = call.getString("data") else {
            call.reject("no data", "FAILED")
            return
        }
        do {
            try FileManager.default.createDirectory(at: KeepPlugin.file.deletingLastPathComponent(), withIntermediateDirectories: true)
            try Data(text.utf8).write(to: KeepPlugin.file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            call.resolve()
        } catch {
            call.reject(error.localizedDescription, "FAILED")
        }
    }

    @objc func read(_ call: CAPPluginCall) {
        guard FileManager.default.fileExists(atPath: KeepPlugin.file.path) else {
            call.resolve(["data": ""])
            return
        }
        do {
            let data = try Data(contentsOf: KeepPlugin.file)
            call.resolve(["data": String(decoding: data, as: UTF8.self)])
        } catch {
            call.reject(error.localizedDescription, "FAILED")
        }
    }
}
