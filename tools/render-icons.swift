// 把 icons/icon.svg 渲染成 App 要用的 PNG：swift tools/render-icons.swift（在仓库根目录运行；只用 macOS 自带的 AppKit，不用装东西）。
// 普通图标和 maskable 共用同一份画面：SVG 主体本身已落在中间直径 80% 的安全圆里。
// 桌面安装也可能使用 maskable，不能再把主体缩小一次，否则与其他 App 的视觉大小不一致。
// 改了 icon.svg 以后重新运行，再跑 node scripts/prepare-release.mjs。
import AppKit
import Foundation

let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
let svgURL = root.appendingPathComponent("icons/icon.svg")
guard let svg = try? String(contentsOf: svgURL, encoding: .utf8) else { fatalError("读不到 icons/icon.svg：请在仓库根目录运行") }

guard svg.contains("<g id=\"artwork\" transform=\"") else { fatalError("icon.svg 里要有 #artwork 和定位主体的 transform") }

func render(_ source: String, size: Int, to name: String) {
    guard let image = NSImage(data: Data(source.utf8)) else { fatalError("AppKit 读不了这个 SVG") }
    guard let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8, samplesPerPixel: 4,
                                        hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0),
          let context = NSGraphicsContext(bitmapImageRep: bitmap) else { fatalError("建不了 \(size)px 的画布") }
    bitmap.size = NSSize(width: size, height: size)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = context
    context.imageInterpolation = .high
    image.draw(in: NSRect(x: 0, y: 0, width: size, height: size), from: .zero, operation: .copy, fraction: 1)
    NSGraphicsContext.restoreGraphicsState()
    guard let png = bitmap.representation(using: .png, properties: [:]) else { fatalError("PNG 导出失败") }
    do { try png.write(to: root.appendingPathComponent("icons/" + name)) } catch { fatalError("写不了 icons/\(name)：\(error)") }
    print("icons/\(name)  \(size)×\(size)")
}

render(svg, size: 180, to: "icon-180.png")
render(svg, size: 192, to: "icon-192.png")
render(svg, size: 512, to: "icon-512.png")
render(svg, size: 512, to: "icon-maskable-512.png")
