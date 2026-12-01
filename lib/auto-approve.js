/**
 * 计划自动批准状态（版权：luosedebai）
 *
 * 两件事：
 *   1) 记住「自动批准处于哪一态」——三态，互斥由本模块唯一裁决：
 *        off     全关（会话键 + 始终键一起清）
 *        once    仅本轮（会话键，turn/end 自动清）
 *        always  始终（default 键，不随任务结束复位）
 *      判定与作答仍在 lib/sound.js 的 waiting 状态机里：PLAN_TOOL 那一刻 isOn() 为真，
 *      条目就带 auto 标记，user-questions/request 命中 plan-review 时直接回批准答案。
 *   2) 记住「运行出错后自动续跑」的连续上限（默认 3，0 = 关闭）。
 *
 * 键位：
 *   "default"  = 始终自动批准（客户端右侧那颗「闪电+圆圈」）
 *   session-xx = 仅本轮自动批准（客户端左侧那颗「闪电+横线」）
 *
 * 落盘：
 *   auto-approve.json  {"<key>": true}   —— 旧文件可直接读，无迁移
 *   auto-resume.json   {"limit": 3}      —— 缺失或损坏一律回落 3
 *
 * @module auto-approve
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { homedir } from 'node:os'

const DSH_HOME = process.env.DSH_HOME || join(homedir(), '.dsh')
// 设置目录沿用 luo-dsh002-notify：改名后老配置继续可读，不丢邮件与提示音设置。
const STATE_DIR = join(DSH_HOME, 'luo-dsh002-notify')
const STATE_FILE = join(STATE_DIR, 'auto-approve.json')
const RESUME_FILE = join(STATE_DIR, 'auto-resume.json')
const DEFAULT_KEY = 'default'

/** 自动续跑上限的默认值与合法区间（0 = 不自动续跑）。 */
export const RESUME_LIMIT_DEFAULT = 3
export const RESUME_LIMIT_MIN = 0
export const RESUME_LIMIT_MAX = 10

/** key -> true。内存里判，落盘一份防重启丢状态。 */
let enabled = load()
/** 连续自动续跑上限。 */
let resumeLimit = loadResumeLimit()

function load() {
  const m = new Map()
  try {
    const obj = JSON.parse(readFileSync(STATE_FILE, 'utf8'))
    if (obj && typeof obj === 'object') {
      for (const k of Object.keys(obj)) if (obj[k] === true) m.set(k, true)
    }
  } catch (err) {
    /* 没有状态文件是正常的：默认全关 */
  }
  return m
}

function persist() {
  try {
    mkdirSync(dirname(STATE_FILE), { recursive: true })
    const obj = {}
    for (const k of enabled.keys()) obj[k] = true
    writeFileSync(STATE_FILE, JSON.stringify(obj), 'utf8')
  } catch (err) {
    /* 落盘失败不影响本次会话内的判定 */
  }
}

function loadResumeLimit() {
  try {
    const obj = JSON.parse(readFileSync(RESUME_FILE, 'utf8'))
    const n = Number(obj && obj.limit)
    if (Number.isInteger(n) && n >= RESUME_LIMIT_MIN && n <= RESUME_LIMIT_MAX) return n
  } catch (err) {
    /* 没有设置文件 = 用默认值 */
  }
  return RESUME_LIMIT_DEFAULT
}

/**
 * 当前连续自动续跑上限。
 * @returns {number} 0..10；0 表示关掉自动续跑
 */
export function getResumeLimit() {
  return resumeLimit
}

/**
 * 改写连续自动续跑上限。越界夹到 0..10，非数字原样返回不改。
 * @param {unknown} value
 * @returns {number} 生效后的值
 */
export function setResumeLimit(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return resumeLimit
  const clamped = Math.max(RESUME_LIMIT_MIN, Math.min(RESUME_LIMIT_MAX, Math.round(n)))
  resumeLimit = clamped
  try {
    mkdirSync(dirname(RESUME_FILE), { recursive: true })
    writeFileSync(RESUME_FILE, JSON.stringify({ limit: clamped }), 'utf8')
  } catch (err) {
    /* 落盘失败不影响本次进程内的行为 */
  }
  return clamped
}

/** 某个会话是否开自动批准：始终优先，其次看会话键。 */
export function isOn(sid) {
  if (enabled.get(DEFAULT_KEY) === true) return true
  return Boolean(sid) && enabled.get(sid) === true
}

/**
 * 某个会话当前处于哪一态。
 * @param {string} sid
 * @returns {'off'|'once'|'always'}
 */
export function modeOf(sid) {
  if (enabled.get(DEFAULT_KEY) === true) return 'always'
  if (sid && enabled.get(sid) === true) return 'once'
  return 'off'
}

/** 底层单键开关：sid 传 "default" 表示改始终态。 */
export function setOn(sid, on) {
  if (!sid) return
  if (on) enabled.set(sid, true)
  else enabled.delete(sid)
  persist()
}

/**
 * 三态切换，互斥在这里保证：设 once 必清 default，设 always 必清会话键。
 * @param {string} sid
 * @param {'off'|'once'|'always'} mode
 * @returns {'off'|'once'|'always'} 生效后的态（会话 id 缺失时返回 off）
 */
export function setMode(sid, mode) {
  const next = mode === 'always' ? 'always' : mode === 'once' ? 'once' : 'off'

  // 「关」是全局关：必须连 default 键一起清。只删会话键时，宿主会一直报 always，
  // 弹窗里的「始终」就永远关不掉（2026-11-19 用户报的那个 bug，根因就在这里）。
  if (next === 'off' && sid) enabled.delete(DEFAULT_KEY)

  // 「始终」是全局态：客户端在设置页把 session 传成 "default" 时同样按 always 处理。
  if (sid === DEFAULT_KEY) {
    if (next === 'off') enabled.delete(DEFAULT_KEY)
    else enabled.set(DEFAULT_KEY, true)
    persist()
    return next === 'off' ? 'off' : 'always'
  }

  if (!sid) return 'off'
  if (next === 'always') {
    enabled.delete(sid)
    enabled.set(DEFAULT_KEY, true)
  } else if (next === 'once') {
    enabled.delete(DEFAULT_KEY)
    enabled.set(sid, true)
  } else {
    enabled.delete(sid)
  }
  persist()
  return next
}

/** 任务结束即复位：只清会话级，不动「始终」。 */
export function resetSession(sid) {
  if (sid && enabled.has(sid)) {
    enabled.delete(sid)
    persist()
  }
}

/** 状态路由用的快照。 */
export function snapshot() {
  const list = []
  const modes = {}
  for (const k of enabled.keys()) {
    list.push(k)
    modes[k] = k === DEFAULT_KEY ? 'always' : 'once'
  }
  return {
    enabled: list,
    modes,
    default: enabled.get(DEFAULT_KEY) === true,
    resumeLimit,
    stateFile: STATE_FILE,
    resumeFile: RESUME_FILE,
  }
}
