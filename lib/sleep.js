/**
 * 任务完成后自动启动「倒计时睡眠」脚本（版权：luosedebai）
 *
 * 做三件事：
 *   1) 记住开关 / 倒计时秒数 / 脚本路径（~/.dsh/luo-dsh002-notify/sleep.json，坏文件回落默认）；
 *   2) 在**新控制台窗口**里启动睡眠脚本，窗口内任意键可取消（脚本自带）；
 *   3) 记录最近一次启动/取消/失败，供设置页与 `verify-routes.ps1` 断言。
 *
 * 为什么用 `cmd /c start "" /wait` 而不是直接 spawn pwsh：
 *   DSH 是 GUI 进程，没有可用的控制台。直接 spawn 控制台子进程时子进程拿不到
 *   可读的控制台，脚本里的 `[Console]::KeyAvailable` 永远为假，「按任意键取消」失效。
 *   `start` 会为子进程**强制新建**一个控制台窗口；`/wait` 让 cmd 等脚本结束，
 *   于是 cmd 的 pid 就是可 taskkill /T 的树根，取消不会留下孤儿进程。
 *   `windowsHide:true` 只隐藏 cmd 自己那一层，睡眠窗口仍然可见（已实测 MainWindowHandle != 0）。
 *
 * 取消语义：
 *   · 用户在窗口里按键 → 脚本自己退出（窗口关闭，机器不睡）；
 *   · 用户又发消息（宿主 turn/start）或手动点设置页按钮 → taskkill /T /F 结束整棵树。
 *
 * @module sleep
 */
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'

const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh')
const STATE_DIR = join(DSH_HOME, 'luo-dsh002-notify')
const STATE_FILE = join(STATE_DIR, 'sleep.json')

/** 倒计时秒数的合法区间。 */
export const SECONDS_MIN = 30
export const SECONDS_MAX = 3600
export const SECONDS_DEFAULT = 300
export const REASON_DEFAULT = '任务已完成，准备睡眠'

/**
 * 默认脚本：插件自带的 assets/sleep-countdown.ps1。
 * 路径可在设置页改；被移动/改名时 startCountdown 只记错误，不会崩。
 */
export const DEFAULT_SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sleep-countdown.ps1')

/** 当前配置。 */
let config = load()
/** 正在跑的 cmd 进程（start /wait 的树根）。 */
let child = null
/** 最近一次启动的结论。 */
let last = null

function clampSeconds(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return config && Number.isFinite(config.seconds) ? config.seconds : SECONDS_DEFAULT
  return Math.max(SECONDS_MIN, Math.min(SECONDS_MAX, Math.round(n)))
}

function load() {
  const out = { enabled: true, seconds: SECONDS_DEFAULT, script: DEFAULT_SCRIPT }
  try {
    const raw = JSON.parse(readFileSync(STATE_FILE, 'utf8'))
    if (raw && typeof raw === 'object') {
      if (raw.enabled === false) out.enabled = false
      const n = Number(raw.seconds)
      if (Number.isFinite(n)) out.seconds = Math.max(SECONDS_MIN, Math.min(SECONDS_MAX, Math.round(n)))
      if (typeof raw.script === 'string' && raw.script.trim()) out.script = raw.script.trim()
    }
  } catch (err) {
    /* 没有设置文件 = 用默认值；损坏同样回落 */
  }
  return out
}

function persist() {
  try {
    mkdirSync(dirname(STATE_FILE), { recursive: true })
    writeFileSync(STATE_FILE, JSON.stringify({ enabled: config.enabled, seconds: config.seconds, script: config.script }), 'utf8')
  } catch (err) {
    /* 落盘失败不影响本次进程内的行为 */
  }
}

/** 当前配置（含状态文件路径与区间，设置页据此渲染）。 */
export function getSleepConfig() {
  return {
    enabled: config.enabled,
    seconds: config.seconds,
    script: config.script,
    stateFile: STATE_FILE,
    secondsMin: SECONDS_MIN,
    secondsMax: SECONDS_MAX,
  }
}

/**
 * 改配置（只认 enabled / seconds / script 三个字段）。
 * @param {object} patch
 * @returns {object} 生效后的配置
 */
export function setSleepConfig(patch) {
  if (patch && typeof patch === 'object') {
    if (patch.enabled !== undefined) config.enabled = patch.enabled === true
    if (patch.seconds !== undefined) config.seconds = clampSeconds(patch.seconds)
    if (patch.script !== undefined) {
      const p = String(patch.script || '').trim()
      config.script = p || DEFAULT_SCRIPT
    }
    persist()
  }
  return getSleepConfig()
}

/** 脚本是否存在（设置页显示「不存在」而不是静默失败）。 */
export function getScriptStatus() {
  let exists = false
  try { exists = existsSync(config.script) } catch (err) {}
  return { path: config.script, exists }
}

/** 是否有一个倒计时窗口正在跑。 */
export function isRunning() {
  return !!(child && child.exitCode === null && child.signalCode === null)
}

/** 最近一次启动的结论（未启动过为 null）。 */
export function getLastSleep() {
  return last
}

/** /state 与设置页共用的一份快照。 */
export function snapshot() {
  return {
    config: getSleepConfig(),
    script: getScriptStatus(),
    running: isRunning(),
    lastSleep: last,
  }
}

/** pwsh 不在 PATH 时退回 powershell.exe；只解析一次。 */
let shellCache = ''
function resolveShell() {
  if (shellCache) return shellCache
  if (process.platform !== 'win32') { shellCache = 'pwsh'; return shellCache }
  try {
    const r = spawnSync('where.exe', ['pwsh.exe'], { windowsHide: true, stdio: 'ignore' })
    if (r && r.status === 0) { shellCache = 'pwsh.exe'; return shellCache }
  } catch (err) { /* 继续试 powershell */ }
  shellCache = 'powershell.exe'
  return shellCache
}

/** 启动参数（单独导出便于离线核对，不启动进程）。 */
export function buildStartArgs(scriptPath, seconds, reason) {
  return {
    file: 'cmd.exe',
    args: [
      '/c', 'start', '', '/wait',
      resolveShell(), '-NoProfile', '-ExecutionPolicy', 'Bypass',
      '-File', String(scriptPath),
      '-Seconds', String(clampSeconds(seconds)),
      '-Reason', String(reason || REASON_DEFAULT),
    ],
  }
}

/** taskkill 整棵进程树（cmd + pwsh）。 */
function killTree(pid) {
  try {
    const r = spawnSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
    return !!(r && r.status === 0)
  } catch (err) {
    return false
  }
}

/**
 * 在新控制台窗口里启动倒计时睡眠脚本。
 * 已有计时器在跑时先杀掉旧的再起新的，绝不叠窗口。
 * @param {string} [scriptPath] 省略 = 用配置里的脚本
 * @param {number} [seconds] 省略 = 用配置里的秒数
 * @param {string} [reason]
 * @returns {{started:boolean, pid?:number, restarted?:boolean, error?:string, lastSleep?:object}}
 */
export function startCountdown(scriptPath, seconds, reason) {
  const conf = getSleepConfig()
  const script = String(scriptPath || conf.script)
  const secs = clampSeconds(seconds === undefined ? conf.seconds : seconds)
  const why = String(reason || REASON_DEFAULT)

  if (!existsSync(script)) {
    last = { at: Date.now(), ok: false, script, seconds: secs, reason: why, error: '脚本不存在: ' + script }
    return { started: false, error: last.error, lastSleep: last }
  }

  let restarted = false
  if (isRunning()) { killTree(child.pid); restarted = true }

  const built = buildStartArgs(script, secs, why)
  try {
    const proc = spawn(built.file, built.args, { detached: true, stdio: 'ignore', windowsHide: true })
    const pid = proc.pid
    child = proc
    last = { at: Date.now(), ok: true, pid, script, seconds: secs, reason: why, running: true, restarted }
    proc.on('error', function (err) {
      last = { at: Date.now(), ok: false, pid, script, seconds: secs, reason: why, error: String((err && err.message) || err) }
      if (child === proc) child = null
    })
    proc.on('exit', function (code, signal) {
      if (last && last.pid === pid) {
        last.endedAt = Date.now()
        last.exitCode = code === null ? 0 : code
        last.signal = signal || ''
        last.running = false
      }
      if (child === proc) child = null
    })
    try { proc.unref() } catch (err) {}
    return { started: true, pid, restarted, lastSleep: last }
  } catch (err) {
    last = { at: Date.now(), ok: false, script, seconds: secs, reason: why, error: String((err && err.message) || err) }
    return { started: false, error: last.error, lastSleep: last }
  }
}

/**
 * 取消正在跑的倒计时。
 * @param {string} [reason] turn-start / manual / restart
 * @returns {{cancelled:boolean, pid:number}}
 */
export function cancelCountdown(reason) {
  const proc = child
  if (!proc || proc.exitCode !== null) {
    if (last && last.running === true) { last.running = false; last.cancelled = String(reason || 'manual') }
    return { cancelled: false, pid: proc ? proc.pid : 0 }
  }
  const pid = proc.pid
  const ok = killTree(pid)
  if (last && last.pid === pid) {
    last.running = false
    last.cancelled = String(reason || 'manual')
    last.cancelledAt = Date.now()
  }
  return { cancelled: ok, pid }
}
