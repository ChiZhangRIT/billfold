// 钱夹的后台核对启动器（Billfold Launcher，应用标识 com.billfold.launcher）。
// 为什么要它：launchd 直接启动的 /bin/zsh 读不了「文稿」里的项目——macOS 的隐私保护算在启动它的程序名下，zsh 没有授权；
// 给 /bin/zsh 完全磁盘访问权限又太宽（以后所有被 launchd、cron 直接启动的 zsh 脚本都能读整个磁盘）。
// 所以用一个有自己应用标识的小程序：用户在系统的文件夹选择框里选过 billfold 和 billfold-data，存成书签；launchd 每天启动它，
// 它用书签取得这两个文件夹的访问，再启动固定的 tools/benefits-update.sh。不接受别的命令，不联网，不读私人记录。
// 授权会不会传给它启动的 zsh、Node、Git、Codex 不靠猜：diagnose 一个个试，结果写进 ~/Library/Logs/billfold-launcher-diagnose.json。
// 由 tools/benefits-install.mjs 编译、签名、放到 ~/Library/Application Support/Billfold Launcher/；改了这个文件要重新编译，重新编译以后要重新授权。
import AppKit
import Darwin
import Foundation

let env = ProcessInfo.processInfo.environment
let home = NSHomeDirectory()
// 测试把书签、记录放到临时目录；平时是 ~/Library/Application Support/Billfold Launcher 和 ~/Library/Logs
let supportDir = env["BILLFOLD_LAUNCHER_HOME"] ?? home + "/Library/Application Support/Billfold Launcher"
let logDir = env["BILLFOLD_LOG_DIR"] ?? home + "/Library/Logs"
let foldersFile = supportDir + "/folders.json"
let diagnoseFile = logDir + "/billfold-launcher-diagnose.json"
let lastFile = logDir + "/billfold-launcher-last.json"
let scriptRel = "tools/benefits-update.sh"
let checkRel = "tools/background-check.mjs"
let build = Bundle.main.object(forInfoDictionaryKey: "BillfoldSourceHash") as? String ?? ""

// 自己的退出码不和核对脚本的（0、2–8）撞：launchd 记下的退出码一看就知道是启动器这一层没过
let EXIT_USAGE: Int32 = 64, EXIT_NOACCESS: Int32 = 77, EXIT_CONFIG: Int32 = 78

func tilde(_ s: String) -> String { s.replacingOccurrences(of: home, with: "~") }
func isoNow() -> String { ISO8601DateFormatter().string(from: Date()) }
func errText(_ code: Int32) -> String { String(cString: strerror(code)) }
func say(_ s: String) { FileHandle.standardOutput.write(Data((s + "\n").utf8)) }

@discardableResult
func writeJSON(_ path: String, _ obj: [String: Any]) -> Bool {
  try? FileManager.default.createDirectory(atPath: (path as NSString).deletingLastPathComponent, withIntermediateDirectories: true)
  guard let data = try? JSONSerialization.data(withJSONObject: obj, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]) else { return false }
  let tmp = path + ".tmp"
  guard FileManager.default.createFile(atPath: tmp, contents: data + Data("\n".utf8), attributes: [.posixPermissions: 0o600]) else { return false }
  return rename(tmp, path) == 0
}

// ---------- 书签 ----------

struct Folder { let path: String; let url: URL; let stale: Bool }

func readFolders() -> [String: Any]? {
  guard let d = FileManager.default.contents(atPath: foldersFile) else { return nil }
  return (try? JSONSerialization.jsonObject(with: d)) as? [String: Any]
}

/// 书签 → 文件夹（.withoutUI：后台不能弹窗问「找不到了，要不要重新找」）
func resolve(_ role: String, _ o: [String: Any]) -> (Folder?, String) {
  guard let r = o[role] as? [String: Any], let b64 = r["bookmark"] as? String, let data = Data(base64Encoded: b64) else { return (nil, "没有授权") }
  var stale = false
  do {
    let url = try URL(resolvingBookmarkData: data, options: [.withSecurityScope, .withoutUI], relativeTo: nil, bookmarkDataIsStale: &stale)
    return (Folder(path: url.path, url: url, stale: stale), stale ? "书签过期（文件夹被移动或改名过）" : "")
  } catch {
    return (nil, "书签用不了：\(error.localizedDescription)")
  }
}

func bookmark(_ u: URL) throws -> [String: Any] {
  ["path": u.path, "bookmark": try u.bookmarkData(options: [.withSecurityScope], includingResourceValuesForKeys: nil, relativeTo: nil).base64EncodedString()]
}

func saveFolders(repo: URL, data: URL) throws -> Bool {
  writeJSON(foldersFile, ["version": 1, "at": isoNow(), "build": build, "repo": try bookmark(repo), "data": try bookmark(data)])
}

// ---------- 在启动器自己这个进程里试 ----------

func probeRead(_ p: String) -> (Bool, String) {
  let fd = open(p, O_RDONLY)
  if fd < 0 { return (false, errText(errno)) }
  defer { close(fd) }
  var buf = [UInt8](repeating: 0, count: 512)
  return read(fd, &buf, buf.count) < 0 ? (false, errText(errno)) : (true, "")
}

/// 只打开、不读：billfold-data 里的东西不读内容
func probeOpen(_ p: String) -> (Bool, String) {
  let fd = open(p, O_RDONLY)
  if fd < 0 { return (false, errText(errno)) }
  close(fd)
  return (true, "")
}

/// 打开目录、读一项（名字不记下来）
func probeDir(_ p: String) -> (Bool, String) {
  guard let d = opendir(p) else { return (false, errText(errno)) }
  errno = 0
  let e = readdir(d)
  let err = errno
  closedir(d)
  return e != nil || err == 0 ? (true, "") : (false, errText(err))
}

func probeChdir(_ p: String) -> (Bool, String) {
  defer { _ = chdir(home) }
  if chdir(p) != 0 { return (false, errText(errno)) }
  var buf = [CChar](repeating: 0, count: Int(PATH_MAX))
  return getcwd(&buf, buf.count) == nil ? (false, "getcwd: " + errText(errno)) : (true, "")
}

// ---------- 启动子进程 ----------

final class Box { var data = Data() }
struct Ran { var code: Int32 = -1; var out = ""; var err = ""; var timedOut = false; var spawnError = "" }

func cStrings(_ a: [String]) -> [UnsafeMutablePointer<CChar>?] { a.map { strdup($0) } + [nil] }

/// 子进程用启动器的环境（launchd 给的 BILLFOLD_*、CODEX_BIN……）加上 extra；工作目录是家目录，项目路径用参数传
func spawnChild(_ exe: String, _ args: [String], extra: [String: String], capture: (Int32, Int32)?, ownGroup: Bool) -> (pid_t, String) {
  var fa: posix_spawn_file_actions_t? = nil
  var attr: posix_spawnattr_t? = nil
  posix_spawn_file_actions_init(&fa)
  posix_spawnattr_init(&attr)
  defer { posix_spawn_file_actions_destroy(&fa); posix_spawnattr_destroy(&attr) }
  posix_spawn_file_actions_addopen(&fa, 0, "/dev/null", O_RDONLY, 0)
  if let (o, e) = capture {
    posix_spawn_file_actions_adddup2(&fa, o, 1)
    posix_spawn_file_actions_adddup2(&fa, e, 2)
  } else {
    posix_spawn_file_actions_adddup2(&fa, 1, 1)
    posix_spawn_file_actions_adddup2(&fa, 2, 2)
  }
  if #available(macOS 26, *) { posix_spawn_file_actions_addchdir(&fa, home) } else { posix_spawn_file_actions_addchdir_np(&fa, home) }
  // 信号恢复默认：启动器为了转发而忽略的 SIGTERM / SIGINT 不能传给子进程（被忽略的信号 exec 以后还是被忽略）
  var def = sigset_t(), none = sigset_t()
  sigemptyset(&def); sigaddset(&def, SIGTERM); sigaddset(&def, SIGINT); sigaddset(&def, SIGHUP)
  sigemptyset(&none)
  posix_spawnattr_setsigdefault(&attr, &def)
  posix_spawnattr_setsigmask(&attr, &none)
  var flags = Int32(POSIX_SPAWN_CLOEXEC_DEFAULT | POSIX_SPAWN_SETSIGDEF | POSIX_SPAWN_SETSIGMASK)
  // 诊断的子进程自成一组：超时可以连孙进程一起结束；正式核对留在启动器的组里，launchd 停任务时照旧整组收拾
  if ownGroup { flags |= Int32(POSIX_SPAWN_SETPGROUP); posix_spawnattr_setpgroup(&attr, 0) }
  posix_spawnattr_setflags(&attr, Int16(flags))
  var e = env
  for (k, v) in extra { e[k] = v }
  let argv = cStrings([exe] + args), envp = cStrings(e.map { "\($0.key)=\($0.value)" })
  defer { argv.forEach { free($0) }; envp.forEach { free($0) } }
  var pid: pid_t = 0
  let rc = posix_spawn(&pid, exe, &fa, &attr, argv, envp)
  return rc == 0 ? (pid, "") : (0, errText(rc))
}

func decode(_ status: Int32) -> Int32 {
  let sig = status & 0x7f
  return sig == 0 ? (status >> 8) & 0xff : 128 + sig
}

/// 诊断用：收集输出、有时限（超时多半是在等系统的权限对话框）
func runCapture(_ exe: String, _ args: [String], extra: [String: String] = [:], timeout: TimeInterval = 20) -> Ran {
  var ran = Ran()
  var po: [Int32] = [0, 0], pe: [Int32] = [0, 0]
  guard pipe(&po) == 0, pipe(&pe) == 0 else { ran.spawnError = errText(errno); return ran }
  let (pid, err) = spawnChild(exe, args, extra: extra, capture: (po[1], pe[1]), ownGroup: true)
  close(po[1]); close(pe[1])
  let out = Box(), errBox = Box(), g = DispatchGroup()
  for (fd, box) in [(po[0], out), (pe[0], errBox)] {
    g.enter()
    DispatchQueue.global().async {
      box.data = FileHandle(fileDescriptor: fd, closeOnDealloc: true).readDataToEndOfFile()
      g.leave()
    }
  }
  if pid == 0 {
    ran.spawnError = err
    _ = g.wait(timeout: .now() + 2)
    return ran
  }
  let deadline = Date().addingTimeInterval(timeout)
  var status: Int32 = 0
  while true {
    let r = waitpid(pid, &status, WNOHANG)
    if r == pid { break }
    if r < 0 && errno != EINTR { break }
    if Date() > deadline {
      ran.timedOut = true
      killpg(pid, SIGTERM)
      usleep(500_000)
      killpg(pid, SIGKILL)
      _ = waitpid(pid, &status, 0)
      break
    }
    usleep(50_000)
  }
  _ = g.wait(timeout: .now() + 5)
  ran.code = ran.timedOut ? -1 : decode(status)
  ran.out = String(decoding: out.data, as: UTF8.self)
  ran.err = String(decoding: errBox.data, as: UTF8.self)
  return ran
}

/// 权限挡住了（zsh 写小写的 operation not permitted）
func denies(_ text: String) -> Bool { text.range(of: "operation not permitted", options: .caseInsensitive) != nil || text.range(of: "permission denied", options: .caseInsensitive) != nil }

/// 一行错误摘要：超时、启动不了，或者 stderr 里最相关的一行（家目录写成 ~）
func noteOf(_ r: Ran) -> String {
  if r.timedOut { return "超时（可能在等系统的权限对话框）" }
  if !r.spawnError.isEmpty { return "启动不了：" + r.spawnError }
  let lines = r.err.split(separator: "\n").map { String($0).trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
  let line = lines.first { denies($0) } ?? lines.first ?? (r.code == 0 ? "" : "退出码 \(r.code)")
  return String(tilde(line).prefix(200))
}

// ---------- 三种用法 ----------

/// authorize：用系统的文件夹选择框选 billfold 和 billfold-data，存成书签。选的不是安装器说的那个文件夹就不存
func authorize(repoPath: String, dataPath: String) -> Int32 {
  let app = NSApplication.shared
  app.setActivationPolicy(.accessory)
  app.activate(ignoringOtherApps: true)
  func alert(_ title: String, _ text: String) {
    let a = NSAlert()
    a.messageText = title
    a.informativeText = text
    a.runModal()
  }
  func pick(_ expected: String, _ what: String) -> URL? {
    let p = NSOpenPanel()
    p.canChooseDirectories = true
    p.canChooseFiles = false
    p.allowsMultipleSelection = false
    p.canCreateDirectories = false
    p.prompt = "授权"
    p.message = "选择\(what)文件夹：\(tilde(expected))"
    p.directoryURL = URL(fileURLWithPath: expected).deletingLastPathComponent()
    return p.runModal() == .OK ? p.url : nil
  }
  let want = (URL(fileURLWithPath: repoPath).standardized.path, URL(fileURLWithPath: dataPath).standardized.path)
  guard let repo = pick(want.0, "钱夹的仓库 billfold ") else { alert("没有授权", "取消了，原来的授权没有改。"); return 1 }
  guard repo.standardized.path == want.0 else { alert("选错了文件夹", "要选的是 \(tilde(want.0))，选的是 \(tilde(repo.path))。原来的授权没有改。"); return 1 }
  guard let data = pick(want.1, "私人数据 billfold-data ") else { alert("没有授权", "取消了，原来的授权没有改。"); return 1 }
  guard data.standardized.path == want.1 else { alert("选错了文件夹", "要选的是 \(tilde(want.1))，选的是 \(tilde(data.path))。原来的授权没有改。"); return 1 }
  do {
    guard try saveFolders(repo: repo, data: data) else { alert("没存上", "写不了 \(tilde(foldersFile))。"); return 1 }
  } catch {
    alert("没存上", "存书签失败：\(error.localizedDescription)")
    return 1
  }
  // 存好以后马上用书签试一次：只试启动器自己这个进程；子进程要在后台诊断里试
  let (rf, rn) = resolve("repo", readFolders() ?? [:]), (df, dn) = resolve("data", readFolders() ?? [:])
  guard let r = rf, let d = df else { alert("书签用不了", rn + dn); return 1 }
  _ = r.url.startAccessingSecurityScopedResource()
  _ = d.url.startAccessingSecurityScopedResource()
  let a = probeRead(r.path + "/" + scriptRel), b = probeOpen(d.path + "/.git/HEAD")
  r.url.stopAccessingSecurityScopedResource()
  d.url.stopAccessingSecurityScopedResource()
  if a.0 && b.0 {
    alert("已授权两个文件夹", "启动器自己用书签读得到 billfold 和 billfold-data。\n它启动的 zsh、Node、Git、Codex 能不能读还没试：回到「终端」运行\nnode tools/benefits-install.mjs diagnose")
    return 0
  }
  alert("授权存了，但读不到", "billfold：\(a.0 ? "读得到" : a.1)\nbillfold-data：\(b.0 ? "读得到" : b.1)")
  return EXIT_NOACCESS
}

/// 测试用：不弹选择框，直接给两个路径存书签（只在 BILLFOLD_LAUNCHER_HOME 指到临时目录时可用；能存的只是这个进程本来就读得到的地方）
func authorizePaths(repoPath: String, dataPath: String) -> Int32 {
  guard env["BILLFOLD_LAUNCHER_HOME"] != nil else { say("authorize-paths 只给测试用"); return EXIT_USAGE }
  do {
    return try saveFolders(repo: URL(fileURLWithPath: repoPath, isDirectory: true), data: URL(fileURLWithPath: dataPath, isDirectory: true)) ? 0 : 1
  } catch {
    say("存书签失败：\(error.localizedDescription)")
    return 1
  }
}

/// diagnose：只读。启动器自己、它直接启动的 zsh / Node / Git / Codex、再经核对脚本（zsh → Node → Git、Codex）各试一遍。
/// 不读私人记录、不联网、不启动模型（Codex 只跑 --version 和它沙盒里的 wc）
func diagnose() -> Int32 {
  var checks: [[String: Any]] = []
  func add(_ who: String, _ via: String, _ what: String, _ ok: Bool?, _ note: String = "") {
    checks.append(["who": who, "via": via, "what": what, "ok": ok.map { $0 as Any } ?? NSNull(), "note": note])
  }
  let context = getppid() == 1 ? "background" : "foreground"
  var report: [String: Any] = ["version": 1, "at": isoNow(), "context": context, "build": build, "bundle": Bundle.main.bundleIdentifier ?? ""]
  func finish(_ code: Int32) -> Int32 {
    let ok = !checks.contains { ($0["ok"] as? Bool) == false && ($0["what"] as? String) != "no-bookmark" }
    report["checks"] = checks
    report["ok"] = code == 0 && ok
    writeJSON(diagnoseFile, report)
    say("后台诊断（\(context == "background" ? "launchd 启动" : "前台")）：\(code == 0 && ok ? "通过" : "没通过")；详情 \(tilde(diagnoseFile))，或者 node tools/benefits-install.mjs status")
    return code != 0 ? code : (ok ? 0 : 1)
  }
  guard let o = readFolders() else { add("launcher", "self", "folders", false, "没有授权的文件夹：先运行 node tools/benefits-install.mjs authorize"); return finish(EXIT_NOACCESS) }
  let (rf, rn) = resolve("repo", o), (df, dn) = resolve("data", o)
  add("launcher", "self", "folders", rf != nil && df != nil, [rn, dn].filter { !$0.isEmpty }.joined(separator: "；"))
  guard let repo = rf, let data = df else { return finish(EXIT_NOACCESS) }
  report["folders"] = ["repo": tilde(repo.path), "data": tilde(data.path), "stale": repo.stale || data.stale, "at": o["at"] ?? "", "build": o["build"] ?? ""]
  let script = repo.path + "/" + scriptRel, head = data.path + "/.git/HEAD"

  // 先不用书签试一次（子进程、有时限）：读得到说明启动器本身已经有「文稿」或完全磁盘访问权限，不是靠文件夹选择；
  // 读不到是正常的。第一次可能弹出「想访问『文稿』」的对话框
  let pre = runCapture("/bin/zsh", ["-f", "-c", "IFS= read -r l < \"$1\"", "zsh", script], timeout: 45)
  add("zsh", "launcher", "no-bookmark", pre.code == 0, pre.code == 0 ? "" : noteOf(pre))

  let a1 = repo.url.startAccessingSecurityScopedResource(), a2 = data.url.startAccessingSecurityScopedResource()
  defer { if a1 { repo.url.stopAccessingSecurityScopedResource() }; if a2 { data.url.stopAccessingSecurityScopedResource() } }
  add("launcher", "self", "start-access", a1 && a2, a1 && a2 ? "" : "startAccessingSecurityScopedResource 返回 false")
  let c = probeChdir(repo.path); add("launcher", "self", "repo-dir", c.0, c.1)
  let r1 = probeRead(script), r2 = probeRead(repo.path + "/" + checkRel)
  add("launcher", "self", "program-files", r1.0 && r2.0, r1.0 ? r2.1 : r1.1)
  let d1 = probeDir(data.path); add("launcher", "self", "data-dir", d1.0, d1.1)
  let d2 = probeOpen(head); add("launcher", "self", "data-git", d2.0, d2.1)

  // 找程序：和正式核对一样（node 先看 NODE_BIN，git 用 zsh -l 的 PATH，助手看 CODEX_BIN / CLAUDE_BIN）
  let found = runCapture("/bin/zsh", ["-l", "-c", "command -v node; echo ---; command -v git"], timeout: 30)
  let parts = found.out.components(separatedBy: "---")
  let first = { (s: String) in s.split(separator: "\n").map { String($0).trimmingCharacters(in: .whitespaces) }.first { $0.hasPrefix("/") } ?? "" }
  let node = env["NODE_BIN"].flatMap { $0.isEmpty ? nil : $0 } ?? first(parts.first ?? "")
  let git = first(parts.count > 1 ? parts[1] : "")
  let engine = env["BILLFOLD_ENGINE"] ?? "codex"
  let agentName = engine == "claude" ? "claude" : "codex"
  let agent = env[engine == "claude" ? "CLAUDE_BIN" : "CODEX_BIN"] ?? ""
  let exists = { (p: String) in !p.isEmpty && access(p, X_OK) == 0 }
  add("node", "launcher", "found", exists(node), node.isEmpty ? "找不到 node（NODE_BIN 或 zsh -l 的 PATH）" : tilde(node))
  add("git", "launcher", "found", exists(git), git.isEmpty ? "zsh -l 的 PATH 里找不到 git" : tilde(git))
  add(agentName, "launcher", "found", exists(agent), agent.isEmpty ? "没有设置 \(engine == "claude" ? "CLAUDE_BIN" : "CODEX_BIN")" : tilde(agent))

  // 启动器直接启动的子进程
  let z1 = runCapture("/bin/zsh", ["-f", "-c", "IFS= read -r l < \"$1\"", "zsh", script])
  add("zsh", "launcher", "repo-read", z1.code == 0, z1.code == 0 ? "" : noteOf(z1))
  let z2 = runCapture("/bin/zsh", ["-f", "-c", ": < \"$1\"", "zsh", head])
  add("zsh", "launcher", "data-read", z2.code == 0, z2.code == 0 ? "" : noteOf(z2))
  if exists(git) {
    let g1 = runCapture(git, ["-C", repo.path, "rev-parse", "--show-toplevel"])
    add("git", "launcher", "repo-read", g1.code == 0, g1.code == 0 ? "" : noteOf(g1))
    let g2 = runCapture(git, ["-C", data.path, "rev-parse", "--git-dir"])
    add("git", "launcher", "data-read", g2.code == 0, g2.code == 0 ? "" : noteOf(g2))
  }
  if exists(agent) {
    let v = runCapture(agent, ["--version"], timeout: 30)
    add(agentName, "launcher", "version", v.code == 0, v.code == 0 ? "" : noteOf(v))
    if engine != "claude" {
      for (what, file) in [("repo-read", script), ("data-read", head)] {
        let s = runCapture(agent, ["sandbox", "--", "/usr/bin/wc", "-c", file], timeout: 45)
        // sandbox_apply 失败是外面已经套着沙盒（不是这次要试的）；别的错误也只算没能试，只有 wc 打不开文件才算读不到
        let denied = denies(s.err) && !s.err.contains("sandbox_apply")
        let ok: Bool? = s.code == 0 ? true : denied ? false : nil
        add(agentName, "launcher", what, ok, s.code == 0 ? "" : (ok == nil ? "没能试：" : "") + noteOf(s))
      }
    }
  }
  // 启动器 → Node（Node 再试它启动的 Git、Codex）；启动器 → 核对脚本（zsh → Node → Git、Codex），和正式核对同一条路
  let extra = ["BILLFOLD_DATA": data.path].merging(node.isEmpty ? [:] : ["NODE_BIN": node]) { a, _ in a }
  func merge(_ r: Ran, _ via: String) {
    let line = r.out.split(separator: "\n").last { $0.hasPrefix("{") }.map(String.init) ?? ""
    guard let d = line.data(using: .utf8), let o = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any], let list = o["checks"] as? [[String: Any]] else {
      // 核对脚本那一串最先启动的是 zsh：没有结果多半是 zsh 读不到脚本
      add(via == "zsh-node" ? "zsh" : "node", via, "run", false, noteOf(r).isEmpty ? "没有输出诊断结果" : noteOf(r))
      return
    }
    checks.append(contentsOf: list)
  }
  if exists(node) {
    merge(runCapture(node, [repo.path + "/" + checkRel, "--via", "node"], extra: extra, timeout: 180), "node")
  }
  merge(runCapture("/bin/zsh", ["-l", script, "--diagnose"], extra: extra, timeout: 180), "zsh-node")
  return finish(0)
}

/// run：launchd 每天启动的就是这个。用书签取得两个文件夹的访问，启动固定的核对脚本，退出码照它的
func run() -> Int32 {
  var last: [String: Any] = ["version": 1, "at": isoNow(), "build": build]
  func done(_ code: Int32, _ phase: String, _ reason: String = "") -> Int32 {
    last["exit"] = code
    last["phase"] = phase
    last["reason"] = reason
    last["endedAt"] = isoNow()
    writeJSON(lastFile, last)
    if !reason.isEmpty { say("Billfold Launcher：" + reason) }
    return code
  }
  guard let o = readFolders() else { return done(EXIT_NOACCESS, "authorize", "没有授权的文件夹：在「终端」运行 node tools/benefits-install.mjs authorize") }
  let (rf, rn) = resolve("repo", o), (df, dn) = resolve("data", o)
  guard let repo = rf, let data = df else { return done(EXIT_NOACCESS, "authorize", "文件夹授权用不了（\([rn, dn].filter { !$0.isEmpty }.joined(separator: "；"))）：重新运行 authorize") }
  let a1 = repo.url.startAccessingSecurityScopedResource(), a2 = data.url.startAccessingSecurityScopedResource()
  defer { if a1 { repo.url.stopAccessingSecurityScopedResource() }; if a2 { data.url.stopAccessingSecurityScopedResource() } }
  let script = repo.path + "/" + scriptRel
  let r = probeRead(script)
  guard r.0 else { return done(r.1.contains("No such file") ? EXIT_CONFIG : EXIT_NOACCESS, "access", "读不到 \(tilde(script))：\(r.1)") }
  // 书签过期但还能用（文件夹被移动过又能找到）：换一份新的，下次不用重新授权
  if repo.stale || data.stale { _ = try? saveFolders(repo: repo.url, data: data.url) }
  let (pid, err) = spawnChild("/bin/zsh", ["-l", script], extra: ["BILLFOLD_DATA": data.path], capture: nil, ownGroup: false)
  guard pid != 0 else { return done(EXIT_CONFIG, "spawn", "启动不了 /bin/zsh：\(err)") }
  last["phase"] = "running"
  last["pid"] = Int(pid)
  writeJSON(lastFile, last)
  // launchd 停任务时发 SIGTERM 给启动器：转给核对脚本，等它自己收拾完（锁、助手的进程组）
  signal(SIGTERM, SIG_IGN)
  signal(SIGINT, SIG_IGN)
  let sources = [SIGTERM, SIGINT].map { s -> DispatchSourceSignal in
    let src = DispatchSource.makeSignalSource(signal: s, queue: .global())
    src.setEventHandler { kill(pid, s) }
    src.resume()
    return src
  }
  var status: Int32 = 0
  while waitpid(pid, &status, 0) < 0 && errno == EINTR {}
  sources.forEach { $0.cancel() }
  last["pid"] = nil
  return done(decode(status), "done")
}

let args = Array(CommandLine.arguments.dropFirst())
func opt(_ name: String) -> String? { args.firstIndex(of: name).flatMap { $0 + 1 < args.count ? args[$0 + 1] : nil } }
switch args.first {
case "run" where args.count == 1: exit(run())
case "diagnose" where args.count == 1: exit(diagnose())
case "authorize":
  guard let r = opt("--repo"), let d = opt("--data") else { say("用法：authorize --repo <billfold> --data <billfold-data>"); exit(EXIT_USAGE) }
  exit(authorize(repoPath: r, dataPath: d))
case "authorize-paths":
  guard let r = opt("--repo"), let d = opt("--data") else { exit(EXIT_USAGE) }
  exit(authorizePaths(repoPath: r, dataPath: d))
default:
  say("Billfold Launcher 只做三件事：run（launchd 用）、diagnose（只读诊断）、authorize --repo … --data …（选文件夹）")
  exit(EXIT_USAGE)
}
