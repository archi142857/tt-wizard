import ImageIO
import UIKit
import UniformTypeIdentifiers
import XCTest

/// 고른 사진을 줄이는 것(PickedImage) — 백엔드 update257. 고르는 창은 둘러보기(scripts/ios_tour.py)가 본다
final class PickTests: XCTestCase {
    /// 왼쪽 위 네모만 빨간 그림. 찍은 때, 위치, 기기 이름을 넣는다. clear 면 나머지가 투명하다
    private func photo(_ width: Int, _ height: Int, turned: Int = 1, as type: UTType = .jpeg, clear: Bool = false) throws -> Data {
        let frame = CGRect(x: 0, y: 0, width: width, height: height)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = !clear
        let image = UIGraphicsImageRenderer(size: frame.size, format: format).image { context in
            if !clear {
                UIColor.blue.setFill()
                context.fill(frame)
            }
            UIColor.red.setFill()
            context.fill(CGRect(x: 0, y: 0, width: width / 2, height: height / 2))
        }
        let out = NSMutableData()
        let file = try XCTUnwrap(CGImageDestinationCreateWithData(out, type.identifier as CFString, 1, nil))
        let facts: [CFString: Any] = [
            kCGImagePropertyOrientation: turned,
            kCGImagePropertyGPSDictionary: [
                kCGImagePropertyGPSLatitude: 37.46, kCGImagePropertyGPSLatitudeRef: "N", kCGImagePropertyGPSLongitude: 126.95, kCGImagePropertyGPSLongitudeRef: "E"
            ] as [CFString: Any],
            kCGImagePropertyExifDictionary: [kCGImagePropertyExifDateTimeOriginal: "2026:12:26 07:00:00"] as [CFString: Any],
            kCGImagePropertyTIFFDictionary: [kCGImagePropertyTIFFModel: "지어낸 폰"] as [CFString: Any]
        ]
        CGImageDestinationAddImage(file, try XCTUnwrap(image.cgImage), facts as CFDictionary)
        XCTAssertTrue(CGImageDestinationFinalize(file))
        return out as Data
    }

    private func facts(_ data: Data) throws -> [CFString: Any] {
        let source = try XCTUnwrap(CGImageSourceCreateWithData(data as CFData, nil))
        return try XCTUnwrap(CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any])
    }

    /// 그 자리(왼쪽 위에서부터, 0~1)의 색 [빨강, 초록, 파랑]
    private func color(_ data: Data, _ x: Double, _ y: Double) throws -> [Int] {
        let image = try XCTUnwrap(UIImage(data: data)?.cgImage)
        var dot = [UInt8](repeating: 0, count: 4)
        try dot.withUnsafeMutableBytes { bytes in
            let context = try XCTUnwrap(CGContext(data: bytes.baseAddress, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
                                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
            let left = (x * Double(image.width)).rounded(.down), top = (y * Double(image.height)).rounded(.down)
            context.draw(image, in: CGRect(x: -left, y: top + 1 - Double(image.height), width: Double(image.width), height: Double(image.height)))
        }
        return dot.prefix(3).map { Int($0) }
    }

    /// 돌려 찍은 큰 사진: 바로 세워 줄이고, 위치와 찍은 때와 기기 이름이 없다
    func testPhoto() throws {
        let from = try photo(4000, 3000, turned: 6) // 오른쪽으로 90도 돌려 보라는 표시
        XCTAssertNotNil(try facts(from)[kCGImagePropertyGPSDictionary]) // 시험이 제 할 일을 하나
        let made = try XCTUnwrap(PickedImage.smaller(from))
        XCTAssertEqual([UInt8](made.prefix(3)), [0xFF, 0xD8, 0xFF])
        let image = try XCTUnwrap(UIImage(data: made)?.cgImage)
        XCTAssertLessThan(image.width, image.height)
        XCTAssertEqual(Double(image.height) / Double(image.width), 4.0 / 3.0, accuracy: 0.01)
        XCTAssertEqual(Double(image.width * image.height), PickedImage.area, accuracy: 10_000)
        let seen = try facts(made)
        XCTAssertNil(seen[kCGImagePropertyGPSDictionary])
        XCTAssertEqual((seen[kCGImagePropertyOrientation] as? NSNumber)?.intValue ?? 1, 1)
        XCTAssertNil((seen[kCGImagePropertyTIFFDictionary] as? [CFString: Any])?[kCGImagePropertyTIFFModel])
        XCTAssertNil((seen[kCGImagePropertyExifDictionary] as? [CFString: Any])?[kCGImagePropertyExifDateTimeOriginal])
        for word in ["2026:12:26", "지어낸 폰"] { XCTAssertNil(made.range(of: Data(word.utf8)), word) }
        let corner = try color(made, 0.9, 0.1), other = try color(made, 0.1, 0.1) // 빨간 네모가 오른쪽 위로 온다
        XCTAssertTrue(corner[0] > 200 && corner[2] < 60, "\(corner)")
        XCTAssertTrue(other[0] < 60 && other[2] > 200, "\(other)")
    }

    /// 작은 그림은 키우지 않고, 화면을 여럿 이은 캡처는 긴 쪽을 넘기지 않는다
    func testSizes() throws {
        func size(_ width: Int, _ height: Int) throws -> [Int] {
            let made = try XCTUnwrap(PickedImage.smaller(try photo(width, height, as: .png)))
            let image = try XCTUnwrap(UIImage(data: made)?.cgImage)
            return [image.width, image.height]
        }
        XCTAssertEqual(try size(300, 200), [300, 200])
        XCTAssertEqual(try size(1080, 2340), [1080, 2340])
        let long = try size(400, 12_000)
        XCTAssertEqual(long[1], Int(PickedImage.side))
        XCTAssertEqual(Double(long[0]), 400 * PickedImage.side / 12_000, accuracy: 1)
    }

    /// 투명한 곳은 하얗게(칠하지 않으면 까맣게 나온다), 이미지가 아닌 것은 nil
    func testClearAndBroken() throws {
        let made = try XCTUnwrap(PickedImage.smaller(try photo(200, 200, as: .png, clear: true)))
        let blank = try color(made, 0.9, 0.9), red = try color(made, 0.1, 0.1)
        XCTAssertTrue(blank.allSatisfy { $0 > 240 }, "\(blank)")
        XCTAssertTrue(red[0] > 200 && red[1] < 60, "\(red)")
        for wrong in [Data(), Data("<html></html>".utf8), Data([0xFF, 0xD8, 0xFF, 0xE0])] { XCTAssertNil(PickedImage.smaller(wrong)) }
    }
}
