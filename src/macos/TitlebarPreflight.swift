import AppKit

// Electron's single-instance lock forwards a second launch to the old process.
// A debugging pipe cannot be handed over that way.
let automatic = CommandLine.arguments.dropFirst().first == "--cold-launch"
let id = "com.google.antigravity"
guard let host = NSRunningApplication.runningApplications(withBundleIdentifier: id)
    .first(where: { !$0.isTerminated }) else { exit(automatic ? 10 : 0) }

struct Session: Decodable {
    let pid: Int32
    let state: String
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let status = FileManager.default.homeDirectoryForCurrentUser
    .appendingPathComponent("Library/Caches/local.antigravity-quota.titlebar/session.json")
if let data = try? Data(contentsOf: status),
   let session = try? JSONDecoder().decode(Session.self, from: data),
   session.pid == host.processIdentifier,
   (automatic || ["mounted", "hidden"].contains(session.state)),
   let attrs = try? FileManager.default.attributesOfItem(atPath: status.path),
   let modified = attrs[.modificationDate] as? Date, -modified.timeIntervalSinceNow < 15 {
    if !automatic { host.activate(options: [.activateIgnoringOtherApps]) }
    exit(10)
}

if automatic {
    // Only a newly started, matching original app may be handed off. Recheck
    // the opt-in on disk before sending a normal macOS quit request.
    let config = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent(".gemini/antigravity/plugin_data/antigravity-quota/config.json")
    struct Preferences: Decodable {
        let showCapsule: Bool?
        let autoEmbedOnLaunch: Bool
    }
    guard CommandLine.arguments.count == 3,
          Int32(CommandLine.arguments[2]) == host.processIdentifier,
          host.bundleURL?.path == "/Applications/Antigravity.app",
          let start = host.launchDate, (0...45).contains(-start.timeIntervalSinceNow),
          let data = try? Data(contentsOf: config),
          let prefs = try? JSONDecoder().decode(Preferences.self, from: data),
          prefs.autoEmbedOnLaunch, prefs.showCapsule != false else { exit(10) }

    // Reject duplicate requests for this boot, even if multiple servers start.
    let dir = status.deletingLastPathComponent()
    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    let stamp = dir.appendingPathComponent("handoff")
    let fd = open(stamp.path, O_CREAT | O_RDWR | O_NOFOLLOW, 0o600)
    guard fd >= 0, flock(fd, LOCK_EX | LOCK_NB) == 0 else { exit(10) }
    let boot = Data("\(host.processIdentifier)-\(Int(start.timeIntervalSince1970))".utf8)
    guard (try? Data(contentsOf: stamp)) != boot else { exit(10) }
    let file = FileHandle(fileDescriptor: fd, closeOnDealloc: false)
    do {
        try file.truncate(atOffset: 0)
        try file.write(contentsOf: boot)
    } catch { exit(10) }
} else {
    app.activate(ignoringOtherApps: true)
    let alert = NSAlert()
    alert.messageText = "重开 Antigravity 以启用标题栏胶囊？"
    alert.informativeText = "当前窗口没有连接胶囊启动器。重开可能中断正在进行的任务，请先保存工作。"
    alert.addButton(withTitle: "取消")
    alert.addButton(withTitle: "重开并启用")
    guard alert.runModal() == .alertSecondButtonReturn else { exit(10) }
    host.activate(options: [.activateIgnoringOtherApps])
}
guard host.terminate() else { exit(10) }
// Never force a quit or dismiss an unsaved-work prompt.
let deadline = Date().addingTimeInterval(12)
while !host.isTerminated && Date() < deadline {
    RunLoop.current.run(until: Date().addingTimeInterval(0.1))
}
guard host.isTerminated,
      !NSRunningApplication.runningApplications(withBundleIdentifier: id).contains(where: { !$0.isTerminated })
else { exit(10) }
