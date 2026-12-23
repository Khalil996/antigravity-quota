import AppKit
import SwiftUI
import WebKit

struct Usage: Decodable {
    let five, week: Double?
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

func remaining(_ value: Double?) -> String {
    guard let n = value else { return "—" }
    return String(format: n.rounded() == n ? "%.0f%%" : "%.1f%%", n)
}

final class Model: ObservableObject {
    @Published var usage: Usage?
    @Published var expanded = false
    @Published var loading = false
    @Published var failed = false
    var updated = Date.distantPast
    var summary: String?
    var panelHeight: CGFloat = 380

    func refresh() {
        guard !loading else { return }
        loading = true
        FileHandle.standardOutput.write(Data("refresh\n".utf8))
    }

    func receive(_ line: String) {
        updated = Date()
        loading = false
        usage = try? JSONDecoder().decode(Usage.self, from: Data(line.utf8))
        failed = usage == nil
        summary = failed ? nil : line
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
                    Text("额度暂不可用")
                } else if let usage = model.usage {
                    Text("剩余").foregroundColor(.secondary)
                    Text("5h").foregroundColor(.secondary)
                    Text(remaining(usage.five)).fontWeight(.semibold)
                    Divider().frame(height: 11)
                    Text("7day").foregroundColor(.secondary)
                    Text(remaining(usage.week)).fontWeight(.semibold)
                } else {
                    Text("正在读取额度…")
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
        .help("官方剩余额度（各模型组最低值），点击查看明细")
    }
}

// Share the exact same monitor with the embedded titlebar. This local view
// can request a refresh or open the existing titlebar launcher.
final class MonitorBridge: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
    let model: Model
    private var ready = false
    lazy var view: WKWebView = {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self, name: "refresh")
        let web = WKWebView(frame: NSRect(x: 0, y: 0, width: 376, height: 380), configuration: config)
        web.navigationDelegate = self
        web.wantsLayer = true
        web.layer?.cornerRadius = 14
        web.layer?.masksToBounds = true
        let file = URL(fileURLWithPath: CommandLine.arguments[0])
            .deletingLastPathComponent().appendingPathComponent("titlebar-widget.js")
        guard let script = try? String(contentsOf: file, encoding: .utf8) else {
            web.loadHTMLString("请运行 npm run build:titlebar", baseURL: nil)
            return web
        }
        let html = """
        <!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
        <style>html{color-scheme:light dark}body{margin:0}main{height:100vh;overflow:hidden}</style>
        </head><body><main></main><script>
        \(script)
        const monitor = QuotaWidget.createPanel(
          () => window.webkit.messageHandlers.refresh.postMessage('refresh'), false,
          () => window.webkit.messageHandlers.refresh.postMessage('switchMode'),
          theme => window.webkit.messageHandlers.refresh.postMessage('theme:' + theme),
          height => window.webkit.messageHandlers.refresh.postMessage('height:' + height));
        document.querySelector('main').append(monitor.root);
        setInterval(monitor.tick, 15000);
        </script></body></html>
        """
        web.loadHTMLString(html, baseURL: nil)
        return web
    }()

    init(_ model: Model) { self.model = model }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let action = message.body as? String else { return }
        if action.hasPrefix("height:"), let height = Int(action.dropFirst(7)), (224...380).contains(height) {
            model.panelHeight = CGFloat(height)
        }
        if action == "refresh" { model.refresh() }
        if ["theme:light", "theme:dark", "theme:system"].contains(action) {
            FileHandle.standardOutput.write(Data((action + "\n").utf8))
        }
        if action == "switchMode" {
            let launcher = URL(fileURLWithPath: CommandLine.arguments[0])
                .deletingLastPathComponent().appendingPathComponent("Antigravity 胶囊.app")
            NSWorkspace.shared.open(launcher)
        }
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        ready = true
        update()
    }
    func update() {
        guard ready, let summary = model.summary else { return }
        view.callAsyncJavaScript("monitor.update(JSON.parse(payload), timestamp)", arguments: [
            "payload": summary, "timestamp": model.updated.timeIntervalSince1970 * 1000
        ], in: nil, in: .page, completionHandler: nil)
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
    lazy var monitor = MonitorBridge(model)
    lazy var details: NSPanel = {
        let window = panel(EmptyView(), shadow: true)
        window.contentView = monitor.view
        return window
    }()
    var outsideClick: Any?
    var timer: Timer?
    var activationObserver: NSObjectProtocol?

    func toggle() {
        if model.expanded { collapse(); return }
        model.expanded = true
        model.refresh()
        placeDetails()
        monitor.update()
        details.orderFrontRegardless()
        outsideClick = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) {
            [weak self] _ in self?.collapse()
        }
    }

    func collapse() {
        guard model.expanded else { return }
        model.expanded = false
        details.orderOut(nil)
        monitor.view.evaluateJavaScript("monitor.closeMenu()", completionHandler: nil)
        if let monitor = outsideClick { NSEvent.removeMonitor(monitor) }
        outsideClick = nil
    }

    func placeDetails() {
        let screen = pill.screen?.visibleFrame ?? pill.frame
        let height = min(model.panelHeight, max(160, pill.frame.minY - screen.minY - 14))
        let x = max(screen.minX + 6, min(pill.frame.maxX, screen.maxX - 6) - 376)
        let y = max(screen.minY + 6, pill.frame.minY - 6 - height)
        let frame = NSRect(x: x, y: y, width: 376, height: height)
        if details.frame != frame { details.setFrame(frame, display: true) }
    }

    // Quartz uses the primary display's upper left. AppKit uses its lower left.
    static func anchor(for bounds: CGRect, primaryHeight: CGFloat) -> CGRect? {
        guard bounds.width >= 540, bounds.height >= 300 else { return nil }
        return CGRect(x: bounds.maxX - 100 - 214, y: primaryHeight - bounds.minY - 31,
                      width: 214, height: 24)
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
                DispatchQueue.main.async {
                    self.model.receive(line)
                    if self.model.expanded { self.monitor.update() }
                }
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
