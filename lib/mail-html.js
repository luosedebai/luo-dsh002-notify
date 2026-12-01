/**
 * 把通知渲染成一封 HTML 邮件。
 *
 * 纯文本邮件在手机上就是一堆等宽的行，扫不出「这条要不要紧」。这一层让状态第一眼成立：
 * 一条色条、一个大标题、下面是定位信息。语气也不写成机器报表 —— 它是发给人的。
 *
 * 三条硬约束，改动时别破坏：
 *   1. **全部内联样式**。Gmail / QQ 邮箱会剥掉 <style>，外链 CSS 更不用说。
 *   2. **不引用任何外部资源**。没有图片、没有字体、没有 CDN —— 客户端默认拦图，
 *      挂了图只会变成一排破图标，比没有还难看。
 *   3. **纯文本版本必须同时存在**（email.js 的 composeMail 两边一起给）。
 */

/** 状态 → 主色。色条、标题、按钮都用它。 */
const TONE = {
  completed: { accent: '#12a150', soft: '#eaf8f0' },
  error: { accent: '#dc2626', soft: '#fdecec' },
  stopped: { accent: '#d97706', soft: '#fdf4e5' },
  approval: { accent: '#7c3aed', soft: '#f3edff' },
  question: { accent: '#2563eb', soft: '#eaf1fe' },
  plan: { accent: '#0d9488', soft: '#e6f7f5' },
}

/** HTML 转义：会话名、错误信息、回复摘要都是用户内容，必须过一遍。 */
function esc(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** 多行文本 → 保留换行的 HTML。 */
function paragraphs(text) {
  return esc(text).split('\n').map(function (line) { return line.replace(/\s+$/, '') }).join('<br>')
}

/**
 * 渲染一封通知邮件。
 *
 * @param {object} input
 * @param {'completed'|'error'|'stopped'|'approval'|'question'|'plan'} input.tone - 决定配色
 * @param {string} input.icon - 图标字符（✅ / ⚠️ / 🔐 / ❓）
 * @param {string} input.status - 状态词，如「已完成」
 * @param {string} input.line - 一句人话（这封邮件想让你做什么 / 发生了什么）
 * @param {string} input.title - 会话名
 * @param {string} input.workspace - 工作区路径
 * @param {string} input.time - 时间字符串
 * @param {string} [input.detail] - 展开段：错误原因 / 授权原因 / 问题与选项
 * @param {string} [input.reply] - 助手最后回复摘要
 * @param {string} [input.meta] - 一行附加信息（如「第 3 轮 · 用时 7 分 24 秒」）
 * @param {string} [input.link] - 「回到 harness」的地址；空则不画按钮
 * @returns {string} 完整 HTML 文档
 */
export function renderMailHtml(input) {
  const tone = TONE[input.tone] || TONE.completed
  const accent = tone.accent
  const soft = tone.soft
  const out = []

  out.push('<!DOCTYPE html>')
  out.push('<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>')
  out.push('<body style="margin:0;padding:24px 12px;background:#f2f4f7;'
    + 'font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',\'Microsoft YaHei\',sans-serif">')
  out.push('  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;'
    + 'overflow:hidden;box-shadow:0 2px 8px rgba(20,30,50,.09)">')
  out.push('    <div style="height:5px;background:' + accent + '"></div>')
  out.push('    <div style="padding:26px 26px 28px">')

  // 图标 + 状态：整封信的视觉重心
  out.push('      <div style="font-size:30px;line-height:1;margin-bottom:12px">' + esc(input.icon) + '</div>')
  out.push('      <div style="color:' + accent + ';font-size:20px;font-weight:600;letter-spacing:.2px">'
    + esc(input.status) + '</div>')
  if (input.line) {
    out.push('      <div style="color:#5b616b;font-size:14px;line-height:1.6;margin-top:8px">'
      + esc(input.line) + '</div>')
  }

  // 定位信息表
  out.push('      <table cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;width:100%;border-collapse:collapse">')
  const rows = [
    ['会话', input.title],
    ['工作区', input.workspace],
    ['时间', input.time],
    ['本轮', input.meta],
  ]
  for (const pair of rows) {
    const label = pair[0]
    const value = pair[1]
    if (!value) continue
    out.push('        <tr>')
    out.push('          <td style="padding:3px 0;color:#9aa0a8;font-size:12px;width:58px;vertical-align:top">'
      + esc(label) + '</td>')
    out.push('          <td style="padding:3px 0;color:#33383f;font-size:13px;word-break:break-all">'
      + esc(value) + '</td>')
    out.push('        </tr>')
  }
  out.push('      </table>')

  // 展开段
  const detail = String(input.detail || '').trim()
  if (detail) {
    out.push('      <div style="margin-top:20px;padding:14px 16px;background:' + soft + ';border-radius:10px;'
      + 'border-left:3px solid ' + accent + ';color:#33383f;font-size:13px;line-height:1.8">')
    out.push(paragraphs(detail))
    out.push('      </div>')
  }

  const reply = String(input.reply || '').trim()
  if (reply) {
    out.push('      <div style="margin-top:18px">')
    out.push('        <div style="color:#9aa0a8;font-size:12px;margin-bottom:6px">最后回复</div>')
    out.push('        <div style="color:#4a5058;font-size:13px;line-height:1.8;padding-left:12px;'
      + 'border-left:2px solid #e4e6ea">' + paragraphs(reply) + '</div>')
    out.push('      </div>')
  }

  const link = String(input.link || '').trim()
  if (link) {
    out.push('      <div style="margin-top:24px">')
    out.push('        <a href="' + esc(link) + '" style="display:inline-block;padding:10px 20px;background:'
      + accent + ';color:#ffffff;text-decoration:none;border-radius:9px;font-size:13px;font-weight:500">'
      + '回到 harness</a>')
    out.push('      </div>')
  }

  out.push('    </div>')
  out.push('  </div>')
  out.push('  <div style="max-width:520px;margin:16px auto 0;text-align:center;color:#aeb3ba;font-size:11px">'
    + 'luo-dsh002-notify 替你看家</div>')
  out.push('</body></html>')
  return out.join('\n')
}
