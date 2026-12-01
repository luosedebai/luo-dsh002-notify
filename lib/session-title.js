/**
 * 侧栏会话名的读取 —— 让邮件里显示"你在左边看到的那个名字"。
 *
 * DSH 的投影存储换过形态，两代都要认：
 *   新：<DSH_HOME>/storages/session_projcache/sessions/<sid>.json
 *       形如 { version, record: { rows: { title: { ver, seq, val } } } }
 *   旧：<DSH_HOME>/storages/session_projcache.json
 *
 * 都取不到时退回 titleInput（首轮输入），最后才由调用方给一个带 id 短码的名字——
 * 绝不返回"未命名会话"这种没有信息量的东西。
 *
 * 这是 DSH 内部存储格式，不是公开 API，所以整条链路不抛异常：出错就当没有，
 * 按 mtime+size 缓存，避免每封邮件重复解析。
 */
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

import { resolveDshHome } from './mail-config.js'

/** 超过这个大小就不解析了。 */
const MAX_CACHE_BYTES = 32 * 1024 * 1024

/** path -> { key, title }：每会话文件的解析缓存。 */
const fileCache = new Map()
/** 旧单文件的解析缓存。 */
let legacyCache = { key: '', value: null }

function readJsonCached(path) {
  try {
    const stat = statSync(path)
    if (!stat.isFile() || stat.size > MAX_CACHE_BYTES) return null
    const hit = fileCache.get(path)
    const key = `${stat.mtimeMs}:${stat.size}`
    if (hit && hit.key === key) return hit.value
    const value = JSON.parse(readFileSync(path, 'utf8'))
    fileCache.set(path, { key, value })
    return value
  } catch {
    return null
  }
}

function rowText(row) {
  if (!row || typeof row !== 'object') return ''
  const value = row.val
  return typeof value === 'string' && value.trim() ? value.trim() : ''
}

/** 新一代每会话投影：优先 title，其次 titleInput 的首行。 */
export function pickSessionTitle(projection) {
  const rows = projection?.record?.rows
  if (!rows || typeof rows !== 'object') return ''
  const title = rowText(rows.title)
  if (title) return title
  const seed = rowText(rows.titleInput)
  if (seed) {
    const first = seed.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)[0] || ''
    if (first) return first.slice(0, 60)
  }
  return ''
}

/** 旧版单文件投影里取侧栏名（保留兼容）。 */
export function pickProjectedTitle(projection, sessionId) {
  const rows = projection?.tables?.sessions?.[sessionId]?.rows
  if (!rows || typeof rows !== 'object') return ''
  return rowText(rows.title)
}

/** 读取并解析旧版单文件投影（带缓存）。 */
export function readProjectionCache() {
  const path = join(resolveDshHome(), 'storages', 'session_projcache.json')
  try {
    const stat = statSync(path)
    if (!stat.isFile() || stat.size > MAX_CACHE_BYTES) return null
    const key = `${stat.mtimeMs}:${stat.size}`
    if (legacyCache.key === key) return legacyCache.value
    const value = JSON.parse(readFileSync(path, 'utf8'))
    legacyCache = { key, value }
    return value
  } catch {
    legacyCache = { key: '', value: null }
    return null
  }
}

/** 新每会话文件 → 旧单文件 → 空串。 */
export function titleFromProjection(sessionId) {
  if (!sessionId) return ''
  const fresh = pickSessionTitle(
    readJsonCached(join(resolveDshHome(), 'storages', 'session_projcache', 'sessions', `${sessionId}.json`)),
  )
  if (fresh) return fresh
  return pickProjectedTitle(readProjectionCache(), sessionId)
}

/** 清掉缓存（测试用）。 */
export function resetProjectionCache() {
  fileCache.clear()
  legacyCache = { key: '', value: null }
}
