import AppKit
import SwiftUI

struct Usage: Decodable {
    struct Metrics: Decodable {
        let total, input, output, cache, calls: Int
        let hitRate: Double
        let budget: Double?
    }
    let five, day: Metrics
    let status: String
    let available: Bool
    let refreshSeconds: Int

    var tint: Color {
        if !available { return .secondary }
        switch status {
        case "critical": return .red
        case "warning": return .orange
        default: return Color(nsColor: .systemTeal)
        }
    }
}

func tokens(_ n: Int) -> String {
    for (scale, suffix) in [(1_000_000_000, "B"), (1_000_000, "M"), (1_000, "K")] {
        if n >= scale {
            let value = Double(n) / Double(scale)
            return String(format: value >= 100 ? "%.0f" : value >= 10 ? "%.1f" : "%.2f", value) + suffix
        }
    }
    return String(n)
}

final class Model: ObservableObject {
    @Published var usage: Usage?
    @Published var expanded = false
    @Published var loading = false
    @Published var failed = false
    var updated = Date.distantPast

    func refresh() {
        guard !loading else { return }
        loading = true
        FileHandle.standardOutput.write(Data("refresh\n".utf8))
    }

    func receive(_ line: String) {
        updated = Date()
        loading = false
        usage = try? JSONDecoder().decode(Usage.self, from: Data(line.utf8))
        failed = usage == nil || usage?.available == false
    }
}

struct Pill: View {
    @ObservedObject var model: Model
    let toggle: () -> Void
    @State private var hovered = false

    var body: some View {
        let tint = model.usage?.tint ?? .secondary
        Button(action: toggle) {
            HStack(spacing: 6) {
                Image(systemName: "chart.bar.fill").foregroundColor(tint)
                if model.failed {
                    Text("用量暂不可用")
                } else if let usage = model.usage {
                    Text("5h").foregroundColor(.secondary)
                    Text(tokens(usage.five.total)).fontWeight(.semibold)
                    Divider().frame(height: 11)
                    Text("24h").foregroundColor(.secondary)
                    Text(tokens(usage.day.total)).fontWeight(.semibold)
                } else {
                    Text("正在读取用量…")
                }
                Image(systemName: model.expanded ? "chevron.up" : "chevron.down")
                    .font(.system(size: 9, weight: .semibold)).foregroundColor(.secondary)
            }
            .font(.system(size: 11)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.85)
            .padding(.horizontal, 8).frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(tint.opacity(hovered || model.expanded ? 0.19 : 0.08))
            .background(Color(nsColor: .windowBackgroundColor))
            .clipShape(Capsule())
            .overlay(Capsule().strokeBorder(tint.opacity(0.34)))
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .onHover { hovered = $0 }
        .help("近 5 小时和 24 小时的本地 Token 用量（含缓存），点击查看明细")
    }
}

struct Details: View {
    @ObservedObject var model: Model

    func row(_ label: String, _ five: String, _ day: String) -> some View {
        HStack(spacing: 0) {
            Text(label).foregroundColor(.secondary)
            Spacer()
            Text(five).frame(width: 88, alignment: .trailing)
            Text(day).frame(width: 88, alignment: .trailing)
        }
    }

    func percent(_ n: Double?) -> String {
        guard let n = n else { return "—" }
        return String(format: "%.1f%%", n)
    }

    var body: some View {
        VStack(spacing: 10) {
            HStack {
                Text("本地 Token 用量").font(.system(size: 14, weight: .semibold))
                Text("含缓存").font(.caption).foregroundColor(.secondary)
                Spacer()
                Button(action: model.refresh) {
                    Image(systemName: "arrow.clockwise").frame(width: 22, height: 22)
                }.buttonStyle(.plain).disabled(model.loading).help("立即刷新")
            }
            if let usage = model.usage, usage.available {
                let a = usage.five, b = usage.day
                row("", "近 5 小时", "近 24 小时").foregroundColor(.secondary)
                row("总量", tokens(a.total), tokens(b.total)).font(.system(size: 16, weight: .semibold))
                Divider()
                Group {
                    row("新增输入", tokens(a.input), tokens(b.input))
                    row("缓存读取", tokens(a.cache), tokens(b.cache))
                    row("输出", tokens(a.output), tokens(b.output))
                    row("缓存命中率", percent(a.hitRate), percent(b.hitRate))
                    row("模型调用", "\(a.calls) 次", "\(b.calls) 次")
                }
                if a.budget != nil || b.budget != nil {
                    row("预算已用", percent(a.budget), percent(b.budget)).foregroundColor(usage.tint)
                }
                Divider()
                HStack {
                    Text("更新于 ") + Text(model.updated, style: .time)
                    Spacer()
                    Text(usage.refreshSeconds > 0 ? "每 \(usage.refreshSeconds) 秒刷新" : "手动刷新")
                }.font(.caption).foregroundColor(.secondary)
            } else {
                Text(model.failed ? "读取失败，请检查额度监控中的日志目录。" : "正在读取用量…")
                    .foregroundColor(.secondary).frame(maxHeight: .infinity)
            }
        }
        .font(.system(size: 12)).monospacedDigit()
        .padding(16).frame(width: 300)
        .background(Color(nsColor: .windowBackgroundColor))
        .clipShape(RoundedRectangle(cornerRadius: 15))
        .overlay(RoundedRectangle(cornerRadius: 15).strokeBorder(Color.primary.opacity(0.12)))
    }
}

// Both panels accept a first click without pulling keyboard focus out of the chat.
final class Hosting<Content: View>: NSHostingView<Content> {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}

func panel<V: View>(_ view: V, shadow: Bool) -> NSPanel {
    let window = NSPanel(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel],
                         backing: .buffered, defer: false)
    window.isOpaque = false
    window.backgroundColor = .clear
    window.hasShadow = shadow
    window.hidesOnDeactivate = false
    window.becomesKeyOnlyIfNeeded = true
    window.level = .floating
    window.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
    window.contentView = Hosting(rootView: view)
    return window
}

final class Controller {
    let model = Model()
    lazy var pill = panel(Pill(model: model, toggle: { [weak self] in self?.toggle() }), shadow: false)
    lazy var details = panel(Details(model: model), shadow: true)
    var outsideClick: Any?
    var timer: Timer?
    var activationObserver: NSObjectProtocol?

    func toggle() {
        if model.expanded { collapse(); return }
        model.expanded = true
        model.refresh()
        placeDetails()
        details.orderFrontRegardless()
        outsideClick = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) {
            [weak self] _ in self?.collapse()
        }
    }

    func collapse() {
        guard model.expanded else { return }
        model.expanded = false
        details.orderOut(nil)
        if let monitor = outsideClick { NSEvent.removeMonitor(monitor) }
        outsideClick = nil
    }

    func placeDetails() {
        let height = details.contentView!.fittingSize.height
        let screen = pill.screen?.visibleFrame ?? pill.frame
        let x = max(screen.minX + 6, min(pill.frame.maxX, screen.maxX - 6) - 300)
        let y = max(screen.minY + 6, pill.frame.minY - 6 - height)
        let frame = NSRect(x: x, y: y, width: 300, height: height)
        if details.frame != frame { details.setFrame(frame, display: true) }
    }

    // Quartz uses the primary display's upper left. AppKit uses its lower left.
    static func anchor(for bounds: CGRect, primaryHeight: CGFloat) -> CGRect? {
        guard bounds.width >= 540, bounds.height >= 300 else { return nil }
        return CGRect(x: bounds.maxX - 100 - 188, y: primaryHeight - bounds.minY - 31,
                      width: 188, height: 24)
    }

    func hostFrame() -> CGRect? {
        guard let app = NSWorkspace.shared.frontmostApplication,
              app.bundleIdentifier == "com.google.antigravity",
              let primary = NSScreen.screens.first,
              let windows = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements],
                                                       kCGNullWindowID) as? [[String: Any]],
              let host = windows.first(where: {
                  $0[kCGWindowOwnerPID as String] as? pid_t == app.processIdentifier &&
                  $0[kCGWindowLayer as String] as? Int == 0
              }),
              let dict = host[kCGWindowBounds as String] as? NSDictionary,
              let bounds = CGRect(dictionaryRepresentation: dict)
        else { return nil }
        return Self.anchor(for: bounds, primaryHeight: primary.frame.height)
    }

    func track() {
        guard let frame = hostFrame() else {
            collapse()
            if pill.isVisible { pill.orderOut(nil) }
            return
        }
        if pill.frame != frame { pill.setFrame(frame, display: true) }
        if model.expanded { placeDetails() }
        let interval = model.usage?.refreshSeconds ?? 30
        if !pill.isVisible {
            pill.orderFrontRegardless()
            if model.usage == nil { model.refresh() }
        }
        if interval > 0 && Date().timeIntervalSince(model.updated) >= Double(interval) {
            model.refresh()
        }
    }

    // Only poll geometry while Antigravity is frontmost.
    func updateTracking() {
        timer?.invalidate()
        track()
        if NSWorkspace.shared.frontmostApplication?.bundleIdentifier == "com.google.antigravity" {
            timer = Timer.scheduledTimer(withTimeInterval: 0.15, repeats: true) { _ in self.track() }
        }
    }

    func run() {
        DispatchQueue.global().async {
            while let line = readLine() {
                DispatchQueue.main.async { self.model.receive(line) }
            }
            DispatchQueue.main.async { NSApp.terminate(nil) }
        }
        activationObserver = NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.didActivateApplicationNotification, object: nil, queue: .main
        ) { [weak self] _ in self?.updateTracking() }
        updateTracking()
        NSApp.run()
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let controller = Controller()
controller.run()
