import Capacitor
import Photos
import PhotosUI
import SafariServices
import UIKit
import UniformTypeIdentifiers

/// 시간표 이미지(PNG) 공유·저장과 캘린더 파일 공유, 이미지 고르기 — 백엔드 세션(10/30, 파일은 update207, 고르기는 update257). 안드로이드 ImagePlugin.java 와 같은 이름(TTWImage)·같은 약속이고,
/// 화면은 app/src/native.js 의 TTW_APP.shareImage·saveImage·shareFile·openCalendar 로 부른다. MainViewController(SceneDelegate.swift)가 등록한다.
///   share      임시 폴더(tmp/share/)에 PNG 를 쓰고 공유 시트(UIActivityViewController). 지난번 것은 지운다
///   shareFile  캘린더 파일(.ics, text/calendar)을 같은 길로. 다른 mime 은 받지 않는다(UNSUPPORTED). 앱 안 웹뷰는 내려받기를 하지 않아서 이 길뿐이다
///   openCalendar  캘린더에 추가(update215): 이 폰 안에서만 보이는 주소(CalendarPage.swift)를 앱 안 Safari 로 연다. 공유 시트에는 캘린더 앱이 나오지 않아서 이 길을 쓴다.
///              Safari 가 뜨면 끝난 것으로 답하고, 못 열면 "FAILED"(화면: 공유 시트로)
///   save       사진에 추가(PHPhotoLibrary, 추가 전용 권한. 목적 문구는 Info.plist 의 NSPhotoLibraryAddUsageDescription).
///              거절·제한(restricted)이면 "DENIED"(화면: '사진 접근이 꺼져 있어요' [설정] → TTWShell.openSettings), 그 밖의 실패는 "FAILED"
///   pick       이미지 고르기 → { images: [base64 …] }. 그냥 닫으면 빈 목록이고, 읽지 못한 것은 빈 글이다. 화면의 <input type="file"> 을 누르면 native.js 가 부른다:
///              웹뷰의 고르기에는 카메라가 있는데 이 앱에는 카메라 권한 글이 없어서 그것을 누르면 앱이 꺼진다. 시스템이 띄우는 사진 고르기(PHPicker)는 고른 것만 넘겨줘서 권한을 묻지 않는다
///              original 이면 시간표 이미지다: PNG 안의 시간표 자료를 읽으니 파일 그대로 하나, 파일 앱에서도 고른다. 아니면 limit 장까지 줄인 JPEG 로(PickedImage)
///   info       { save: true, share: true, pick: true }. saveFile 은 없다: 아이폰에는 앱이 물어보지 않고 쓸 다운로드 폴더가 없고, 공유 시트의 '파일에 저장'이 그 일을 한다
/// 받은 바이트 그대로 넘긴다(UIImage 로 다시 그리지 않는다): PNG 안의 시간표 자료(iTXt)가 남는다.
@objc(ImagePlugin)
public class ImagePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ImagePlugin"
    public let jsName = "TTWImage"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "shareFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openCalendar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "info", returnType: CAPPluginReturnPromise)
    ]

    private var calendar: CalendarPage?
    private weak var safari: SFSafariViewController?
    /// 고르는 창을 띄운 부름과, 파일 그대로 달라고 했는지
    private var picking: CAPPluginCall?
    private var original = false

    override public func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(cameBack), name: UIApplication.willEnterForegroundNotification, object: nil)
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    private func bytes(_ call: CAPPluginCall) -> Data? {
        guard let text = call.getString("data"), !text.isEmpty else { return nil }
        return Data(base64Encoded: text, options: .ignoreUnknownCharacters)
    }

    /// 파일 이름: 경로·제어 글자를 빼고 ext(.png, .ics)로 끝나게(안드로이드와 같은 규칙)
    static func fileName(_ raw: String?, ext: String = ".png") -> String {
        let bad = CharacterSet(charactersIn: "\\/:*?\"<>|").union(.controlCharacters)
        var name = ""
        for scalar in (raw ?? "").unicodeScalars {
            name.unicodeScalars.append(bad.contains(scalar) ? "_" : scalar)
        }
        name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        if name.isEmpty || name.hasPrefix(".") { name = "timetable" }
        if name.count > 80 { name = String(name.prefix(80)) }
        return name.lowercased().hasSuffix(ext) ? name : name + ext
    }

    /// 받는 파일은 캘린더 하나다(안드로이드 ImagePlugin.extensionFor 와 같다)
    static func fileExtension(_ mime: String?) -> String? {
        return mime == "text/calendar" ? ".ics" : nil
    }

    @objc func share(_ call: CAPPluginCall) {
        guard let data = bytes(call) else {
            call.reject("no image data")
            return
        }
        present(data, name: ImagePlugin.fileName(call.getString("name")), call)
    }

    @objc func shareFile(_ call: CAPPluginCall) {
        guard let (data, name) = calendarFile(call) else { return }
        present(data, name: name, call)
    }

    @objc func openCalendar(_ call: CAPPluginCall) {
        guard let (data, _) = calendarFile(call) else { return }
        let page = CalendarPage(data) { [weak self] in
            DispatchQueue.main.async { self?.closeCalendar() }
        }
        page.open { [weak self] url in
            DispatchQueue.main.async {
                guard let self = self, let url = url, let presenter = self.bridge?.viewController else {
                    page.close()
                    call.reject("no page", "FAILED")
                    return
                }
                self.calendar?.close()
                self.calendar = page
                let safari = SFSafariViewController(url: url)
                safari.delegate = self
                self.safari = safari
                presenter.present(safari, animated: true) {
                    call.resolve()
                }
            }
        }
    }

    /// 쪽의 '앱으로 돌아가기'
    private func closeCalendar() {
        safari?.dismiss(animated: true)
        calendar?.close()
        calendar = nil
    }

    /// 앱이 뒤에 있던 사이에 시스템이 거둔 연결을 다시 잇는다
    @objc private func cameBack() {
        calendar?.open { _ in }
    }

    /// 넘어온 캘린더 파일의 (내용, 이름). 받지 않는 것이면 거절하고 nil
    private func calendarFile(_ call: CAPPluginCall) -> (Data, String)? {
        guard let ext = ImagePlugin.fileExtension(call.getString("mime")) else {
            call.reject("unsupported type", "UNSUPPORTED")
            return nil
        }
        guard let data = bytes(call) else {
            call.reject("no file data")
            return nil
        }
        return (data, ImagePlugin.fileName(call.getString("name"), ext: ext))
    }

    /// 임시 폴더(tmp/share/)에 쓴다. 지난번 것은 지운다. 못 쓰면 거절하고 nil
    private func write(_ data: Data, name: String, _ call: CAPPluginCall) -> URL? {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("share", isDirectory: true)
        let file = dir.appendingPathComponent(name)
        do {
            try? FileManager.default.removeItem(at: dir)
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            try data.write(to: file, options: .atomic)
            return file
        } catch {
            call.reject(error.localizedDescription, "FAILED")
            return nil
        }
    }

    /// 공유 시트를 띄운다. 시트가 뜨면 끝난 것으로 답한다(안드로이드와 같다)
    private func present(_ data: Data, name: String, _ call: CAPPluginCall) {
        guard let file = write(data, name: name, call) else { return }
        DispatchQueue.main.async {
            guard let presenter = self.bridge?.viewController else {
                call.reject("no view", "FAILED")
                return
            }
            let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
            ShellPlugin.anchor(sheet, in: presenter)
            presenter.present(sheet, animated: true) {
                call.resolve()
            }
        }
    }

    @objc func save(_ call: CAPPluginCall) {
        guard let data = bytes(call) else {
            call.reject("no image data")
            return
        }
        let name = ImagePlugin.fileName(call.getString("name"))
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            switch status {
            case .authorized, .limited:
                PHPhotoLibrary.shared().performChanges({
                    let request = PHAssetCreationRequest.forAsset()
                    let options = PHAssetResourceCreationOptions()
                    options.originalFilename = name
                    request.addResource(with: .photo, data: data, options: options)
                }, completionHandler: { done, error in
                    if done {
                        call.resolve()
                    } else {
                        call.reject(error?.localizedDescription ?? "save failed", "FAILED")
                    }
                })
            case .denied, .restricted:
                call.reject("photo access denied", "DENIED")
            default:
                call.reject("photo access unknown", "FAILED")
            }
        }
    }

    @objc func pick(_ call: CAPPluginCall) {
        let original = call.getBool("original") ?? false
        let limit = min(max(call.getInt("limit") ?? 1, 1), 3)
        DispatchQueue.main.async {
            guard let presenter = self.bridge?.viewController, presenter.presentedViewController == nil else {
                call.reject("no view", "FAILED")
                return
            }
            self.picked([]) // 앞의 부름이 답을 못 들은 채 남아 있으면 고르지 않은 것으로 끝낸다
            self.picking = call
            self.original = original
            guard original else {
                self.openPhotos(limit)
                return
            }
            let choice = UIAlertController(title: nil, message: nil, preferredStyle: .actionSheet)
            choice.addAction(UIAlertAction(title: "사진 보관함", style: .default) { [weak self] _ in self?.openPhotos(1) })
            choice.addAction(UIAlertAction(title: "파일 선택", style: .default) { [weak self] _ in self?.openFiles() })
            choice.addAction(UIAlertAction(title: "취소", style: .cancel) { [weak self] _ in self?.picked([]) })
            ShellPlugin.anchor(choice, in: presenter)
            presenter.present(choice, animated: true)
        }
    }

    private func openPhotos(_ limit: Int) {
        var asked = PHPickerConfiguration()
        asked.filter = .images
        asked.selectionLimit = limit
        asked.preferredAssetRepresentationMode = .current // 다른 꼴로 바꾸지 않은 파일
        let picker = PHPickerViewController(configuration: asked)
        picker.delegate = self
        show(picker)
    }

    private func openFiles() {
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.png], asCopy: true)
        picker.delegate = self
        show(picker)
    }

    private func show(_ picker: UIViewController) {
        guard let presenter = bridge?.viewController else {
            picked([])
            return
        }
        picker.presentationController?.delegate = self
        presenter.present(picker, animated: true)
    }

    /// 고른 것을 화면에 넘긴다
    private func picked(_ images: [String]) {
        picking?.resolve(["images": images])
        picking = nil
    }

    /// 화면에 넘길 글. 시간표 이미지는 그대로, 다른 것은 줄여서. 못 읽으면 빈 글
    private static func text(_ data: Data?, original: Bool) -> String {
        guard let data = data, data.count <= 100_000_000 else { return "" }
        if original { return data.count <= 20_000_000 ? data.base64EncodedString() : "" }
        return PickedImage.smaller(data)?.base64EncodedString() ?? ""
    }

    @objc func info(_ call: CAPPluginCall) {
        call.resolve(["save": true, "share": true, "pick": true])
    }
}

/// 고른 이미지들을 차례대로 모은다(읽기가 끝나는 차례는 제각각이다)
private final class PickedList: @unchecked Sendable {
    private let lock = NSLock()
    private var texts: [String]

    init(_ count: Int) {
        texts = [String](repeating: "", count: count)
    }

    func put(_ text: String, at place: Int) {
        lock.lock()
        texts[place] = text
        lock.unlock()
    }

    var all: [String] {
        lock.lock()
        defer { lock.unlock() }
        return texts
    }
}

extension ImagePlugin: PHPickerViewControllerDelegate, UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate {
    public func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        let call = picking, original = self.original, list = PickedList(results.count), reading = DispatchGroup()
        picking = nil
        for (place, result) in results.enumerated() {
            let item = result.itemProvider
            let kinds = item.registeredTypeIdentifiers.filter { UTType($0)?.conforms(to: .image) == true }
            guard let kind = original && kinds.contains(UTType.png.identifier) ? UTType.png.identifier : kinds.first else { continue }
            reading.enter()
            item.loadDataRepresentation(forTypeIdentifier: kind) { data, _ in // 아이클라우드에만 있는 사진은 내려받는다
                list.put(ImagePlugin.text(data, original: original), at: place)
                reading.leave()
            }
        }
        reading.notify(queue: .main) {
            call?.resolve(["images": list.all])
        }
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        let data = urls.first.flatMap { try? Data(contentsOf: $0) }
        for url in urls { try? FileManager.default.removeItem(at: url) } // 앱의 임시 폴더에 복사된 것
        picked([ImagePlugin.text(data, original: original)])
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        picked([])
    }

    /// 창을 끌어 내려 닫았다
    public func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        picked([])
    }
}

extension ImagePlugin: SFSafariViewControllerDelegate {
    /// 왼쪽 위 단추로 닫았다
    public func safariViewControllerDidFinish(_ controller: SFSafariViewController) {
        calendar?.close()
        calendar = nil
    }
}
