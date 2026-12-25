import ImageIO
import UIKit

/// 고른 사진 하나를 웹뷰로 넘기기 좋은 크기로 — 백엔드 update257. 보낼 크기로는 화면(web/js/account.js 의 feedbackImage)이 한 번 더 줄인다.
/// 새로 그린 JPEG 라 찍은 때와 위치, 기기 이름이 없다. 파일을 통째로 펴지 않고 작은 그림부터 만들어서(ImageIO) 큰 사진도 메모리를 적게 쓴다.
enum PickedImage {
    static let area = 4_000_000.0 // 픽셀 수
    static let side = 8192.0 // 긴 쪽. 화면 여럿을 세로로 이은 캡처가 걸린다(account.js 의 IMAGE_SIDE 와 같다)

    /// 이미지가 아니거나 읽지 못하면 nil
    static func smaller(_ data: Data) -> Data? {
        guard let source = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary),
              let facts = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              let width = (facts[kCGImagePropertyPixelWidth] as? NSNumber)?.doubleValue,
              let height = (facts[kCGImagePropertyPixelHeight] as? NSNumber)?.doubleValue,
              width > 0, height > 0 else { return nil }
        let long = max(width, height)
        let scale = min(1, (area / (width * height)).squareRoot(), side / long)
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true, // 파일에 든 작은 미리 보기를 쓰지 않는다
            kCGImageSourceCreateThumbnailWithTransform: true, // 돌려 찍은 사진을 바로 세운다
            kCGImageSourceThumbnailMaxPixelSize: max(1, Int((long * scale).rounded()))
        ]
        guard let picture = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        let frame = CGRect(x: 0, y: 0, width: picture.width, height: picture.height)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = true
        format.preferredRange = .standard
        return UIGraphicsImageRenderer(size: frame.size, format: format).jpegData(withCompressionQuality: 0.9) { context in
            UIColor.white.setFill() // JPEG 에는 투명한 곳이 없다
            context.fill(frame)
            UIImage(cgImage: picture).draw(in: frame)
        }
    }
}
