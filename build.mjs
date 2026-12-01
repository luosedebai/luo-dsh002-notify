#!/usr/bin/env node
/**
 * Build client.js for Noisy-Luo: fuse the two upstream client halves into ONE
 * __ModuleLoader__ module and collapse their two settings entry points into one
 * 「通知」 section with 提示音 / 邮件通知 tabs.
 *
 * Upstream files stay untouched; this reads lib/*-client.src.js and writes client.js.
 * Every rewrite is anchor-based and throws when an anchor disappears, so an upstream
 * update fails loudly instead of silently shipping a half-renamed bundle.
 *
 * ORDER MATTERS: structural edits use the original `dshns-` class names and must run
 * BEFORE the CSS-prefix rename, otherwise their anchors no longer exist.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const lib = join(here, 'lib')

function read(name) { return readFileSync(join(lib, name), 'utf8') }

function must(text, from, to, label) {
  if (!text.includes(from)) throw new Error('anchor missing: ' + label)
  return text.split(from).join(to)
}

function cut(text, from, to, label) {
  const start = text.indexOf(from)
  if (start < 0) throw new Error('anchor missing: ' + label)
  const end = text.indexOf(to, start)
  if (end < 0) throw new Error('end anchor missing: ' + label)
  return text.slice(0, start) + text.slice(end)
}

/* ================= sound half: structural edits first ================= */
let sound = read('sound-client.src.js')

// 1. watermark — the repository footer block, its declaration, and the prop that passes it
const footerStart = sound.indexOf('      var footer = h(')
if (footerStart < 0) throw new Error('anchor missing: footer block')
const footerEnd = sound.indexOf('\n\n', footerStart)
sound = sound.slice(0, footerStart) + sound.slice(footerEnd + 2)
sound = must(sound, ', footer: footer', '', 'panel footer prop')
sound = must(sound, "    var REPO_URL = 'https://github.com/SciF-Lin/dsh-notify-sound-plus'\n", '', 'REPO_URL decl')

// 2. Panel gains an inline mode, so the settings page can embed it instead of opening a modal
sound = must(
  sound,
  "      return h('div', { className: 'dshns-overlay', role: 'presentation' },",
  [
    '      if (props.inline) {',
    "        return h('div', { className: 'dshns-inline' },",
    "          h('div', { className: 'dshns-sheetBody' }, props.children),",
    '        )',
    '      }',
    "      return h('div', { className: 'dshns-overlay', role: 'presentation' },",
  ].join('\n'),
  'panel inline mode',
)
sound = must(
  sound,
  "      return h(Panel, { title: '声音提醒设置', onClose: props.onClose },",
  "      return h(Panel, { title: '声音提醒设置', inline: props.inline, onClose: props.onClose },",
  'panel inline prop',
)

// 2b. inline container styling: the embedded page keeps the sheet body's scroll behaviour
//     but drops the modal frame, since the settings page already provides the frame.
sound = must(
  sound,
  "      '.dshns-sheetBody{",
  "      '.dshns-inline{flex:1;min-height:0}',\n      '.dshns-sheetBody{",
  'inline css',
)

// 3. drop the 通用设置 summary row — there must be exactly one settings entry point
sound = cut(
  sound,
  '      // ① 通用设置里的一行',
  '      // ② 对话输入框左下角的临时静音按钮',
  'general.item registration',
)

// 4. export the page so the merged module can embed it
sound = must(
  sound,
  '    exports.name = PLUGIN_ID',
  [
    '    exports.SettingsPage = function () {',
    '      var rt = useRuntime()',
    '      if (!rt) return null',
    '      return h(SettingsPanel, { rt: rt, inline: true })',
    '    }',
    '    exports.name = PLUGIN_ID',
  ].join('\n'),
  'sound SettingsPage export',
)

/* ================= sound half: namespacing ================= */
sound = must(sound, 'dshns-', 'nl-', 'css prefix')
sound = must(sound, 'dsh-notify-sound-plus', 'noisy-luo-sound', 'sound id')
sound = must(sound, "var ROUTE = '/dsh-notify'", "var ROUTE = '/noisy-luo/sound'", 'sound route')
sound = must(sound, '__DSH_NOTIFY__', '__NOISY_LUO_SOUND__', 'debug global')
sound = must(sound, 'window.__ModuleLoader__.load({', '__register({', 'sound loader')

/* ================= mail half ================= */
let mail = read('email-client.src.js')

// 1. drop the standalone 邮件通知 section; it becomes a tab of the unified page
mail = cut(
  mail,
  '      injectSafely("settings.section", function () {',
  '      // 会话页头最右侧的「离开模式」开关',
  'mail settings.section registration',
)

// 2. export the page component
mail = must(
  mail,
  '    exports.apply = apply;',
  [
    '    exports.SettingsPage = EmailNotifySettings;',
    '    exports.apply = apply;',
  ].join('\n'),
  'mail SettingsPage export',
)

// 3. namespacing
mail = must(mail, 'var ENDPOINT = "/dsh-email-notify";', 'var ENDPOINT = "/noisy-luo/mail";', 'mail endpoint')
mail = must(mail, 'dsh-email-notify', 'noisy-luo-mail', 'mail id/css')
mail = must(mail, 'id: "email-notify-away-mode"', 'id: "noisy-luo-mail-away"', 'away slot id')
mail = must(mail, 'window.__ModuleLoader__.load({', '__register({', 'mail loader')

/* ================= fuse ================= */
const out = [
  '/**',
  ' * Noisy-Luo — client half.',
  ' *',
  ' * One __ModuleLoader__ module carrying both notification halves behind ONE settings',
  ' * entry point: 设置 → 通知, with 提示音 / 邮件通知 as two tabs.',
  ' *',
  ' * Each half was written as a standalone module. They register through a local',
  ' * __register() shim so their factory bodies stay verbatim; apply()/inject are merged',
  ' * here, and the two settings pages are composed into a single section.',
  ' */',
  'window.__ModuleLoader__.load({',
  "  id: 'noisy-luo',",
  '  factory: (require) => {',
  '    var parts = []',
  '    function __register(spec) {',
  '      parts.push(spec.factory(require))',
  '      return parts[parts.length - 1]',
  '    }',
  '',
  '/* ======================= sound half ======================= */',
  sound,
  '',
  '/* ======================= mail half ======================== */',
  mail,
  '',
  '/* ======================= merged exports =================== */',
  "    var React = require('react')",
  '    var h = React.createElement',
  '    var soundMod = parts[0]',
  '    var mailMod = parts[1]',
  '',
  '    var TAB_STYLE = { display: \'flex\', gap: \'2px\', marginBottom: \'10px\', borderBottom: \'1px solid rgba(127,127,127,.25)\' }',
  '    var TAB_BASE = { border: \'none\', background: \'none\', cursor: \'pointer\', padding: \'6px 14px\', fontSize: \'13px\', color: \'inherit\', opacity: 0.6, borderBottom: \'2px solid transparent\', marginBottom: \'-1px\' }',
  '    var TAB_ON = { opacity: 1, borderBottom: \'2px solid currentColor\', fontWeight: 600 }',
  '',
  '    function tabButton(id, label, current, onPick) {',
  '      return h(\'button\', {',
  '        key: id,',
  '        type: \'button\',',
  '        role: \'tab\',',
  '        \'aria-selected\': current === id,',
  '        style: current === id ? Object.assign({}, TAB_BASE, TAB_ON) : TAB_BASE,',
  '        onClick: function () { onPick(id) },',
  '      }, label)',
  '    }',
  '',
  '    /** 设置 → 通知：提示音与邮件通知共用这一个入口。 */',
  '    function UnifiedSettings() {',
  '      var pair = React.useState(\'sound\')',
  '      var tab = pair[0]',
  '      var setTab = pair[1]',
  '      var body = null',
  '      if (tab === \'sound\' && soundMod && soundMod.SettingsPage) body = h(soundMod.SettingsPage)',
  '      else if (tab === \'mail\' && mailMod && mailMod.SettingsPage) body = h(mailMod.SettingsPage)',
  '      return h(\'div\', { className: \'nl-settings\' },',
  '        h(\'div\', { style: TAB_STYLE, role: \'tablist\' },',
  '          tabButton(\'sound\', \'提示音\', tab, setTab),',
  '          tabButton(\'mail\', \'邮件通知\', tab, setTab),',
  '        ),',
  '        body,',
  '      )',
  '    }',
  '',
  '    var merged = { exports: {} }',
  '    var exports = merged.exports',
  "    exports.name = 'noisy-luo'",
  "    exports.inject = ['slots']",
  '',
  '    exports.apply = function (ctx) {',
  '      var disposers = []',
  '      for (var i = 0; i < parts.length; i++) {',
  '        var part = parts[i]',
  '        if (!part || typeof part.apply !== \'function\') continue',
  '        try {',
  '          var off = part.apply(ctx)',
  '          if (typeof off === \'function\') disposers.push(off)',
  '        } catch (err) {',
  '          try { console.warn(\'[noisy-luo] half failed to apply:\', err) } catch (e) {}',
  '        }',
  '      }',
  '      // 唯一的设置入口：两个半侧各自都不再注册设置页。',
  '      try {',
  '        ctx.slots.inject(\'settings.section\', function () {',
  '          return ctx.slots.register({',
  '            name: \'settings.section\',',
  '            id: \'noisy-luo\',',
  '            order: 65,',
  '            label: function () { return \'Noisy-Luo\' },',
  '          }, UnifiedSettings)',
  '        })',
  '      } catch (err) {',
  '        try { console.warn(\'[noisy-luo] settings section failed:\', err) } catch (e) {}',
  '      }',
  '      return function () {',
  '        for (var i = 0; i < disposers.length; i++) { try { disposers[i]() } catch (err) {} }',
  '        for (var j = 0; j < parts.length; j++) {',
  '          var part = parts[j]',
  '          if (part && typeof part.stop === \'function\') { try { part.stop() } catch (err) {} }',
  '        }',
  '      }',
  '    }',
  '',
  '    return merged.exports',
  '  },',
  '})',
  '',
].join('\n')

// ---- 手改守卫 ----
// client.js 里有 build.mjs 生成不出来的东西：输入框那颗双闪电弹窗、合并设置页的
// 「计划自动审批」页签、/state 的 autoApprove 同步。重建会静默吃掉它们，所以：
// client.js 含 HAND-MAINTAINED 标记就拒绝覆盖，让手改永远不可能被一次 build 抹掉。
try {
  const existing = readFileSync(join(here, 'client.js'), 'utf8')
  if (existing.includes('HAND-MAINTAINED')) {
    throw new Error('client.js 含 HAND-MAINTAINED 标记：重建会覆盖手改段落。确认要重建请先手动删掉标记与手改内容。')
  }
} catch (err) {
  if (!err || err.code !== 'ENOENT') throw err // ENOENT = 首次生成，正常
}

writeFileSync(join(here, 'client.js'), out, 'utf8')
console.log('client.js written:', out.length, 'bytes')
