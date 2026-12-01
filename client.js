/**
 * HAND-MAINTAINED: 见 README「手改点」；build.mjs 会拒绝覆盖含此标记的 client.js。
 *
 * luo-dsh002-notify — client half.
 *
 * One __ModuleLoader__ module carrying both notification halves behind ONE settings
 * entry point: 设置 → 通知, with 提示音 / 邮件通知 as two tabs.
 *
 * Each half was written as a standalone module. They register through a local
 * __register() shim so their factory bodies stay verbatim; apply()/inject are merged
 * here, and the two settings pages are composed into a single section.
 */
window.__ModuleLoader__.load({
  id: 'luo-dsh002-notify',
  factory: (require) => {
    var parts = []
    function __register(spec) {
      parts.push(spec.factory(require))
      return parts[parts.length - 1]
    }

/* ======================= sound half ======================= */
/*!
 * luo-dsh002-notify-sound — 客户端半区（Client half）
 *
 * 由 @deepseek-ai/dsh-client-modules 自动扫描 package.json 的 dsh.client 声明，
 * 经 /plugins 路由下发到页面，作为 __ModuleLoader__ 工厂执行。**手写 CJS**，
 * 不引入打包器：外部依赖只有平台种子表里的 react 与官方 ui-primitives。
 *
 * 职责（严格只做这三件事）：
 *   ① UI：在「通用设置」放一行摘要 + 齿轮按钮（齿轮打开官方 Modal 承载完整设置）；
 *      在对话输入框左下角放一个喇叭按钮。
 *   ② 出声：轮询 /dsh-notify/state，宿主说该提示（sound != 'none'）就播那个声音。
 *   ③ 系统通知：宿主说 notify=true 时弹一条系统通知（桌面通知中心/浏览器通知）。
 *
 * 「该不该提示」的判定**全在宿主**（见 lib/index.js 的 resolveSound/resolveNotify）；
 * 这里不做任何模式/静音/小鲸鱼判断，避免前后端各判一半导致行为不一致。
 *
 * ⚠️ 官方 ui-primitives 是**可选**依赖：整个包必须能在缺它时降级运行
 *    （自绘控件），否则一旦宿主版本不同就会整块 UI 白掉。见 PRIMITIVES 探测。
 */
__register({
  // id 必须 === package.json 的 name：宿主用「解析出的包名」标识浏览器模块
  id: 'luo-dsh002-notify-sound',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    var React = require('react')
    var h = React.createElement

    var ROUTE = '/luo-dsh002-notify/sound'
    var POLL_MS = 900
    var PLUGIN_ID = 'luo-dsh002-notify-sound'
    var AUTO_URL = '/luo-dsh002-notify/sound/auto-approve'
    var SLEEP_URL = '/luo-dsh002-notify/sound/sleep'
    var SLEEP_CANCEL_URL = '/luo-dsh002-notify/sound/sleep/cancel'
    var remoted = null

    // ============================================== 官方图标（路径内联，零依赖）
    // 为什么内联而不是 require 官方 ui-primitives 的图标组件：
    // 一是 primitives 在真实宿主里并不总能解析到（拿不到就只能画个文字符号，
    // 齿轮变成 ⚙ 字形，和官方完全不是一回事）；二是即便拿得到，图标组件的
    // 解析结果也会随宿主版本漂移。直接内联官方 artwork 的 path，任何宿主、
    // 任何版本画出来都完全一致。
    //
    // 数据来源：@deepseek-ai/dsh-client-ui-primitives 的 *OutlineArtwork
    //   · viewBox 一律 "0 0 16 16"，path 只带 stroke="currentColor"
    //   · 笔画宽度：Regular = 1，Medium = ICON_MEDIUM_STROKE = 1.3
    var ICON_PATHS = {
      // IconSettingsOutlineArtwork（齿轮；Medium 1.3px，与侧边栏「通用设置」同一个）
      settings: [
        { d: 'M8 9.75012C8.9665 9.75012 9.75 8.96662 9.75 8.00012C9.75 7.03362 8.9665 6.25012 8 6.25012C7.0335 6.25012 6.25 7.03362 6.25 8.00012C6.25 8.96662 7.0335 9.75012 8 9.75012Z' },
        { d: 'M13.0107 7.79377C12.9505 7.89401 12.9205 7.94413 12.9205 7.99951C12.9205 8.0549 12.9505 8.10502 13.0106 8.20528L13.9849 9.83006C14.045 9.93029 14.0751 9.9804 14.0751 10.0358C14.0751 10.0911 14.045 10.1413 13.9849 10.2415L13.0037 11.8777C12.9468 11.9726 12.9184 12.0201 12.8725 12.0461C12.8267 12.072 12.7713 12.072 12.6607 12.072H10.6704C10.5598 12.072 10.5045 12.072 10.4586 12.098C10.4128 12.1239 10.3843 12.1714 10.3274 12.2662L9.33825 13.9142C9.28133 14.009 9.25287 14.0564 9.20703 14.0823C9.16118 14.1083 9.10588 14.1083 8.99529 14.1083H7.00486C6.89426 14.1083 6.83896 14.1083 6.79312 14.0823C6.74727 14.0564 6.71881 14.009 6.6619 13.9142L5.67273 12.2662C5.61581 12.1714 5.58735 12.1239 5.54151 12.098C5.49566 12.072 5.44036 12.072 5.32977 12.072H3.33945C3.2288 12.072 3.17347 12.072 3.12761 12.0461C3.08176 12.0201 3.0533 11.9726 2.9964 11.8777L2.0152 10.2415C1.9551 10.1413 1.92505 10.0911 1.92505 10.0358C1.92505 9.9804 1.9551 9.93029 2.0152 9.83006L2.98951 8.20528C3.04963 8.10502 3.07969 8.0549 3.07969 7.99951C3.07968 7.94413 3.04961 7.89401 2.98946 7.79377L2.01529 6.17011C1.95514 6.06987 1.92507 6.01975 1.92507 5.96437C1.92506 5.90899 1.95512 5.85886 2.01524 5.7586L2.9964 4.1224C3.0533 4.0275 3.08176 3.98005 3.12761 3.95408C3.17347 3.92811 3.2288 3.92811 3.33945 3.92811H5.32977C5.44036 3.92811 5.49566 3.92811 5.54151 3.90216C5.58735 3.87621 5.61581 3.82879 5.67273 3.73397L6.6619 2.08599C6.71881 1.99116 6.74727 1.94375 6.79312 1.9178C6.83896 1.89185 6.89426 1.89185 7.00486 1.89185H8.99529C9.10588 1.89185 9.16118 1.89185 9.20703 1.9178C9.25287 1.94375 9.28133 1.99116 9.33825 2.08599L10.3274 3.73397C10.3843 3.82879 10.4128 3.87621 10.4586 3.90216C10.5045 3.92811 10.5598 3.92811 10.6704 3.92811H12.6607C12.7713 3.92811 12.8267 3.92811 12.8725 3.95408C12.9184 3.98005 12.9468 4.0275 13.0037 4.1224L13.9849 5.7586C14.045 5.85886 14.0751 5.90899 14.0751 5.96437C14.0751 6.01975 14.045 6.06987 13.9849 6.17011L13.0107 7.79377Z', miterlimit: 10 },
      ],
      // IconPlayOutlineArtwork（试听）
      play: [
        { d: 'M8 14.5C11.5899 14.5 14.5 11.5899 14.5 8C14.5 4.41015 11.5899 1.5 8 1.5C4.41015 1.5 1.5 4.41015 1.5 8C1.5 11.5899 4.41015 14.5 8 14.5Z' },
        { d: 'M10.3329 7.91346C10.3996 7.95195 10.3996 8.04818 10.3329 8.08667L6.78304 10.1362C6.71638 10.1747 6.63304 10.1266 6.63304 10.0496L6.63304 5.95055C6.63304 5.87357 6.71638 5.82546 6.78304 5.86395L10.3329 7.91346Z' },
      ],
      // IconChevronDownOutlineArtwork（下拉箭头）
      chevronDown: [
        { d: 'M4 6L7.29289 9.29289C7.68342 9.68342 8.31658 9.68342 8.70711 9.29289L12 6' },
      ],
      // IconCloseOutlineArtwork（关闭）
      close: [
        { d: 'M2.5 2.5L13.5 13.5' },
        { d: 'M13.5 2.5L2.5 13.5' },
      ],
      // IconCheckOutlineArtwork（下拉里选中项右侧的勾）
      check: [
        { d: 'M2.25 8.5L5.49732 11.7473C5.90519 12.1552 6.57263 12.1344 6.95426 11.7018L13.75 4' },
      ],
    }
    var ICON_MEDIUM_STROKE = 1.3

    /** 渲染一个官方轮廓图标。size 默认 16（官方 artwork 的原生尺寸）。 */
    function SvgIcon(props) {
      var paths = ICON_PATHS[props.name] || []
      var size = props.size || 16
      var kids = []
      for (var i = 0; i < paths.length; i++) {
        kids.push(h('path', {
          key: i,
          d: paths[i].d,
          stroke: 'currentColor',
          strokeMiterlimit: paths[i].miterlimit,
        }))
      }
      return h('svg', {
        className: props.className,
        width: size,
        height: size,
        viewBox: '0 0 16 16',
        fill: 'none',
        xmlns: 'http://www.w3.org/2000/svg',
        'aria-hidden': 'true',
        focusable: 'false',
        strokeWidth: props.strokeWidth || ICON_MEDIUM_STROKE,
      }, kids)
    }

    // ============================================================ 合成音色表
    // 每个音符 { f: 频率Hz, t: 起始秒, d: 持续秒, p: 峰值, w: 波形 }
    //
    // 四种默认音刻意在**四个维度上同时拉开**，而不是只换几个音高 —— 只换音高
    // 最容易听混（旧版 done 与 error 都是「下行双音 + 正弦」，实际很难分辨）：
    //
    //   事件     音区        音色      走向        节奏/长短
    //   完成    很高(G6)    正弦      单响        一击 + 长余韵
    //   提问    中高        三角      上行        两音
    //   授权    中          方波      同音重复    三等距短脉冲
    //   出错    偏低        锯齿      下行        两音 + 长尾
    //
    // 音区错开约一个八度，音色四种全不同，节奏型互不重复 —— 任一听觉维度都能区分。
    // 频率都留在 260Hz 以上，笔记本小喇叭也能放出低频段那两声。
    var TONES = {
      // 完成：很高音区的单响铃（和弦同时发声）+ 泛音，最长余韵，全程只有一个起音
      // 基频取 C6 而不是更高的音，避免这个最常触发的事件听起来刺耳
      'default:done': [
        { f: 1046.5, t: 0.0, d: 0.9, p: 0.4, w: 'sine' },
        { f: 1567.98, t: 0.0, d: 0.6, p: 0.14, w: 'sine' },
        { f: 2093.0, t: 0.0, d: 0.4, p: 0.07, w: 'sine' },
      ],
      // 提问：中高音区两音上行（三角波），像把尾音抬起来的问句
      'default:question': [
        { f: 880.0, t: 0.0, d: 0.12, p: 0.4, w: 'triangle' },
        { f: 1318.51, t: 0.14, d: 0.5, p: 0.42, w: 'triangle' },
      ],
      // 授权：中音区同一个音连敲三下（方波），靠节奏而不是音高辨认
      'default:approval': [
        { f: 587.33, t: 0.0, d: 0.08, p: 0.4, w: 'square' },
        { f: 587.33, t: 0.15, d: 0.08, p: 0.4, w: 'square' },
        { f: 587.33, t: 0.3, d: 0.08, p: 0.4, w: 'square' },
      ],
      // 计划待审批：高音区三连上行（正弦），像"提交"的收尾动作，与授权的平敲区分
      'default:plan': [
        { f: 659.25, t: 0.0, d: 0.1, p: 0.34, w: 'sine' },
        { f: 880.0, t: 0.11, d: 0.1, p: 0.36, w: 'sine' },
        { f: 1174.66, t: 0.22, d: 0.34, p: 0.4, w: 'sine' },
      ],
      // 出错：偏低音区下行长音（锯齿波），唯一带粗糙感的负向音色
      'default:error': [
        { f: 466.16, t: 0.0, d: 0.22, p: 0.32, w: 'sawtooth' },
        { f: 349.23, t: 0.2, d: 0.75, p: 0.36, w: 'sawtooth' },
      ],
      'preset:chime': [
        { f: 1567.98, t: 0.0, d: 0.22, p: 0.46, w: 'sine' },
        { f: 1046.5, t: 0.13, d: 0.6, p: 0.44, w: 'sine' },
      ],
      'preset:bell': [
        { f: 1760.0, t: 0.0, d: 0.5, p: 0.38, w: 'sine' },
        { f: 2637.02, t: 0.01, d: 0.34, p: 0.2, w: 'sine' },
        { f: 1318.51, t: 0.02, d: 0.7, p: 0.16, w: 'sine' },
      ],
      'preset:soft': [
        { f: 659.25, t: 0.0, d: 0.3, p: 0.26, w: 'sine' },
        { f: 987.77, t: 0.2, d: 0.55, p: 0.24, w: 'sine' },
      ],
      'preset:alert': [
        { f: 987.77, t: 0.0, d: 0.12, p: 0.42, w: 'square' },
        { f: 987.77, t: 0.2, d: 0.12, p: 0.42, w: 'square' },
        { f: 987.77, t: 0.4, d: 0.2, p: 0.42, w: 'square' },
      ],
      // 水滴：极短的高音一点，几乎不占时间
      'preset:drop': [
        { f: 2093.0, t: 0.0, d: 0.07, p: 0.4, w: 'sine' },
        { f: 1567.98, t: 0.05, d: 0.18, p: 0.22, w: 'sine' },
      ],
      // 叩门：低音区两记短促叩击
      'preset:knock': [
        { f: 261.63, t: 0.0, d: 0.09, p: 0.44, w: 'triangle' },
        { f: 261.63, t: 0.17, d: 0.09, p: 0.44, w: 'triangle' },
      ],
      // 上扬：四音快速上行，收在长音上
      'preset:rise': [
        { f: 523.25, t: 0.0, d: 0.09, p: 0.32, w: 'triangle' },
        { f: 659.25, t: 0.08, d: 0.09, p: 0.34, w: 'triangle' },
        { f: 783.99, t: 0.16, d: 0.09, p: 0.36, w: 'triangle' },
        { f: 1046.5, t: 0.24, d: 0.42, p: 0.38, w: 'triangle' },
      ],
      // 低鸣：单声低沉长音，最不打扰的一种
      'preset:hum': [
        { f: 261.63, t: 0.0, d: 0.85, p: 0.3, w: 'sine' },
        { f: 523.25, t: 0.0, d: 0.5, p: 0.1, w: 'sine' },
      ],
    }

    var EVENT_META = [
      { kind: 'done', label: '任务完成' },
      { kind: 'question', label: '需要回答' },
      { kind: 'approval', label: '需要授权' },
      { kind: 'error', label: '运行出错' },
      { kind: 'plan', label: '计划待审批' },
    ]

    // ================================================================ 样式
    var CSS = [
      '.nl-row{border-bottom:.5px solid var(--dsw-alias-border-l2);padding:16px 0;display:flex;flex-direction:column;gap:10px}',
      '.nl-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.nl-title{color:var(--dsw-alias-label-primary);font-size:14px;line-height:22px;flex:1;min-width:120px}',
      // 标题前的喇叭符号：作为一个独立 span，既不进可读文本（aria-hidden），
      // 也不影响断言/搜索标题文字。
      '.nl-titleIcon{display:inline-block;margin-right:6px;font-size:13px;line-height:1}',
      '.nl-mode{flex:none}',
      '.nl-btn{border:none;border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;padding:6px 12px;cursor:pointer;display:inline-flex;align-items:center;gap:6px}',
      '.nl-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      '.nl-btn:disabled{opacity:.5;cursor:default}',
      // —— 下拉：外观逐条对齐官方 Menu.module.css ——
      '.nl-dd{position:relative;display:inline-flex;flex:none}',
      '.nl-ddTrigger{display:inline-flex;align-items:center;justify-content:space-between;gap:6px;min-width:112px;height:28px;padding:0 6px 0 10px;border:none;border-radius:var(--dsw-radius-sm);background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:20px;cursor:pointer}',
      '.nl-ddTrigger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}',
      '.nl-ddTrigger:disabled{opacity:.4;cursor:not-allowed}',
      '.nl-ddLabel{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left}',
      '.nl-ddCard{box-sizing:border-box;position:absolute;top:calc(100% + 4px);right:0;z-index:100;display:flex;flex-direction:column;padding:4px;min-width:144px;max-width:360px;border-radius:var(--dsw-radius-lg);background:var(--dsw-menu-surface-fill,var(--dsw-alias-bg-overlay));backdrop-filter:var(--dsw-menu-backdrop-filter);box-shadow:var(--dsw-elevation-prominent);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2)}',
      '.nl-ddItem{display:flex;align-items:center;gap:6px;width:100%;min-height:34px;padding:6px 8px;border:none;border-radius:var(--dsw-radius-md);background:transparent;cursor:pointer;font:inherit;font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary);text-align:left}',
      '.nl-ddItem:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      '.nl-ddItemLabel{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.nl-ddCheck{flex:none;color:var(--dsw-alias-label-primary)}',
      // —— 开关：尺寸与配色照抄官方 Switch.module.css ——
      '.nl-switch{box-sizing:border-box;position:relative;flex:0 0 auto;width:36px;height:20px;padding:2px;border:0;border-radius:999px;background:var(--dsw-alias-border-l3);cursor:pointer}',
      '.nl-switch[aria-checked="true"]{background:var(--dsw-alias-brand-primary)}',
      '.nl-switch:disabled{cursor:default;opacity:.5}',
      '.nl-switch:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}',
      '.nl-thumb{display:block;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-label-primary-foreground);transition:transform 120ms ease}',
      '.nl-switch[aria-checked="false"] .nl-thumb{background:var(--dsw-alias-switch-thumb)}',
      '.nl-switch[aria-checked="true"] .nl-thumb{transform:translateX(16px)}',
      '.nl-chk{display:inline-flex;align-items:center;gap:5px;color:var(--dsw-alias-label-secondary);font-size:12px;cursor:pointer;flex:none}',
      '.nl-hint{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      // 图标动作按钮（播放 / 齿轮）：28×28 方形，安静色，hover 转主色 + 浅底
      '.nl-iconbtn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;flex:none;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}',
      '.nl-iconbtn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
      '.nl-iconbtn:disabled{opacity:.4;cursor:not-allowed}',
      '.nl-vol{display:flex;align-items:center;gap:10px}',
      '.nl-vol>input{flex:1;max-width:240px}',
      '.nl-range{flex:1;max-width:200px}',
      '.nl-volv{color:var(--dsw-alias-label-secondary);font-size:12px;width:36px;text-align:right;flex:none}',
      '.nl-customs{display:flex;flex-direction:column;gap:4px}',
      '.nl-custom{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.nl-customname{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:240px}',
      '.nl-x{border:none;background:transparent;color:var(--dsw-alias-state-error-primary);font:inherit;font-size:12px;cursor:pointer;padding:2px 6px}',
      '.nl-msg{font-size:12px;color:var(--dsw-alias-state-warn-primary)}',
      // 独立设置界面：尺寸与样式**逐条对齐官方设置面板**
      // （见 ui-settings-general 的 .panel / .overlay / .mask：
      //   overlay fixed inset 0 + z-index 1000 + 居中 + 24px 边距；
      //   panel 800×800（高度随视口收缩）、radius-panel、bg-layer-2、elevation-prominent）
      '.nl-panel{display:flex;flex-direction:column;gap:0;width:100%}',
      // 分组标题：与官方设置页一致的弱化小标题
      '.nl-pSection{color:var(--dsw-alias-label-secondary);font-size:12px;font-weight:600;letter-spacing:.02em;margin:18px 0 2px}',
      '.nl-pSection:first-child{margin-top:2px}',
      '.nl-pGroup{display:flex;flex-direction:column}',
      // Setting-Cell：左标题(+说明) / 右控件 / 行间发丝线
      // （尺寸照抄官方 ui-settings-general 与 locale 的 LanguageRow）
      '.nl-srow{display:flex;align-items:center;gap:8px;padding:16px 0;border-bottom:.5px solid var(--dsw-alias-border-l2)}',
      '.nl-srow:last-child{border-bottom:none}',
      '.nl-srowText{display:flex;flex-direction:column;flex:1;gap:4px;min-width:0;padding-right:48px}',
      '.nl-srowTitle{color:var(--dsw-alias-label-primary);font-size:14px;line-height:22px;font-weight:400}',
      '.nl-srowDesc{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}',
      '.nl-srowCtl{display:flex;align-items:center;gap:8px;flex:none}',
      '.nl-overlay{position:fixed;inset:0;z-index:1001;display:flex;align-items:center;justify-content:center;padding:max(24px,var(--dsh-frame-overlay-top,24px)) 24px}',
      '.nl-mask{position:absolute;inset:var(--dsh-frame-chrome-top,0px) 0 0;background:var(--dsw-alias-bg-mask-1);backdrop-filter:var(--dsw-mask-blur)}',
      '.nl-sheet{position:relative;z-index:1;box-sizing:border-box;display:flex;flex-direction:column;width:600px;max-width:calc(100vw - 48px);height:min(800px,calc(100vh - 2 * max(24px,var(--dsh-frame-overlay-top,24px))));border-radius:var(--dsw-radius-panel);background:var(--dsw-alias-bg-layer-2);box-shadow:var(--dsw-elevation-prominent);overflow:hidden}',
      '.nl-sheetHead{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:22px 14px 12px 24px;flex:none}',
      '.nl-sheetTitle{margin:0;color:var(--dsw-alias-label-primary);font-size:16px;line-height:24px;font-weight:500}',
      '.nl-close{flex:none;display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border:none;border-radius:var(--dsw-radius-sm);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font:inherit}',
      '.nl-close:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      '.nl-inline{flex:1;min-height:0}',
      '.nl-sheetBody{flex:1;min-height:0;overflow:auto;padding:0 24px 24px;--dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2);--dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2)}',
      // 页脚：常驻在滚动区之外，顶部一条发丝线跟上方的设置行区分开
      '.nl-sheetFoot{flex:none;padding:12px 24px 14px;border-top:.5px solid var(--dsw-alias-border-l2)}',
      '.nl-repo{display:flex;flex-direction:column;gap:2px}',
      '.nl-repoLink{color:var(--dsw-alias-brand-primary);font-size:12px;line-height:18px;text-decoration:none}',
      '.nl-repoLink:hover{text-decoration:underline}',
      '.nl-repoUrl{color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:16px}',
      '.nl-mute{border:none;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;padding:4px;border-radius:var(--dsw-radius-sm);display:inline-flex;align-items:center;line-height:0}',
      '.nl-mute:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
      '.nl-mute[data-muted="1"]{color:var(--dsw-alias-state-warn-primary)}',
    ].join('')

    // ============================================================ 运行期单例
    // 两个 slot（设置行 / 喇叭按钮）共享同一个 runtime，这样静音状态在两边一致。
    var runtime = null

    function createRuntime() {
      var listeners = new Set()
      var state = {
        ready: false,
        muted: false,
        settings: null,     // 宿主下发的设置
        sounds: { builtin: [], custom: [] },
        lastSeq: 0,
        primed: false,
        error: '',
        lastTitle: '',
        lastSession: '',
        notifyPermission: 'default',
      }
      var audioCtx = null
      var masterGain = null
      var ctxBlocked = false
      var pendingSound = null
      var timer = null
      var disposed = false
      var urlCache = {}

      function emit() {
        for (var fn of Array.from(listeners)) {
          try { fn() } catch (err) {}
        }
      }

      function set(patch) {
        var changed = false
        for (var k in patch) {
          if (state[k] !== patch[k]) { state[k] = patch[k]; changed = true }
        }
        if (changed) emit()
      }

      function subscribe(fn) {
        listeners.add(fn)
        return function () { listeners.delete(fn) }
      }

      // ------------------------------------------------------------ 音频
      function ensureAudio() {
        try {
          var Ctor = window.AudioContext || window.webkitAudioContext
          if (!Ctor) return null
          if (!audioCtx) {
            audioCtx = new Ctor()
            masterGain = audioCtx.createGain()
            masterGain.gain.value = volumeOf()
            masterGain.connect(audioCtx.destination)
          }
          if (audioCtx.state === 'suspended') {
            var p = audioCtx.resume()
            if (p && typeof p.then === 'function') p.then(null, function () {})
          }
          return audioCtx
        } catch (err) { return null }
      }

      function volumeOf() {
        var v = state.settings && typeof state.settings.volume === 'number' ? state.settings.volume : 0.6
        return Math.min(1, Math.max(0, v))
      }

      function note(ctx, dest, n, startAt, vol) {
        try {
          var osc = ctx.createOscillator()
          var g = ctx.createGain()
          osc.type = n.w || 'sine'
          osc.frequency.setValueAtTime(n.f, startAt)
          var peak = Math.max(0.0001, n.p * vol)
          g.gain.setValueAtTime(0.0001, startAt)
          g.gain.exponentialRampToValueAtTime(peak, startAt + 0.008)
          g.gain.exponentialRampToValueAtTime(0.0001, startAt + n.d)
          osc.connect(g)
          g.connect(dest)
          osc.start(startAt)
          osc.stop(startAt + n.d + 0.03)
        } catch (err) {}
      }

      /**
       * 「应用在前台运行时不提示」只能由页面判断：只有页面知道窗口是否可见且有焦点。
       * 宿主那一层已经判完静音/模式/小鲸鱼，这一层只补这一个条件。
       */
      function focusedNow() {
        try {
          return document.visibilityState === 'visible' && document.hasFocus()
        } catch (err) { return false }
      }

      /** 播放一个声音 id。所有失败都静默（通知音绝不能反过来炸掉界面）。 */
      function play(soundId, opts) {
        if (!soundId || soundId === 'none') return
        var force = !!(opts && opts.force)
        if (!force && state.settings && state.settings.muteWhenFocused && focusedNow()) return
        if (soundId.indexOf('custom:') === 0) {
          playCustom(soundId.slice('custom:'.length))
          return
        }
        var melody = TONES[soundId]
        if (!melody) return
        var ctx = ensureAudio()
        if (!ctx) return
        if (ctx.state !== 'running') { ctxBlocked = true; pendingSound = soundId; return }
        ctxBlocked = false
        var vol = volumeOf()
        var now = ctx.currentTime + 0.02
        for (var i = 0; i < melody.length; i++) note(ctx, masterGain, melody[i], now + melody[i].t, vol)
      }

      function playCustom(id) {
        try {
          var url = urlCache[id] || (ROUTE + '/audio/' + encodeURIComponent(id))
          var el = new window.Audio(url)
          el.volume = volumeOf()
          var p = el.play()
          if (p && typeof p.catch === 'function') {
            p.catch(function () { ctxBlocked = true; pendingSound = 'custom:' + id })
          }
        } catch (err) {}
      }

      // ------------------------------------------------------- 系统通知
      /** 当前环境是否支持系统通知。 */
      function notificationsSupported() {
        try { return typeof window.Notification === 'function' } catch (err) { return false }
      }

      function permission() {
        try { return notificationsSupported() ? String(window.Notification.permission || 'default') : 'unsupported' } catch (err) { return 'unsupported' }
      }

      /** 请求通知权限（必须在用户手势里调用，否则浏览器直接拒绝）。 */
      function requestPermission() {
        if (!notificationsSupported()) return Promise.resolve('unsupported')
        try {
          var r = window.Notification.requestPermission()
          if (r && typeof r.then === 'function') {
            return r.then(function (v) { emit(); return v }, function () { emit(); return permission() })
          }
        } catch (err) {}
        emit()
        return Promise.resolve(permission())
      }

      var NOTIFY_TEXT = {
        done: { title: '任务完成', body: '本轮任务已完成' },
        question: { title: '需要你回答', body: '正在等待你的回答' },
        approval: { title: '需要你授权', body: '正在等待你的授权' },
        error: { title: '运行出错', body: '本轮以错误结束' },
        plan: { title: '计划待审批', body: '计划写好了，等你点头' },
      }

      /**
       * 弹一条系统通知。
       * 权限没给就静默跳过（不反复弹权限框骚扰用户）。
       * @param {'done'|'question'|'approval'|'error'} kind
       * @param {boolean} force 试听用：绕过权限检查之外的开关（权限仍必须已授予）
       */
      function notifySystem(kind, force) {
        if (!notificationsSupported()) return false
        if (permission() !== 'granted') return false
        var meta = NOTIFY_TEXT[kind] || NOTIFY_TEXT.done
        try {
          var title = meta.title
          var body = meta.body
          // 带上会话名，多个会话同时跑时能分清是哪一个
          var st = state.settings
          if (state.lastTitle) body = state.lastTitle + ' · ' + body
          var n = new window.Notification(title, {
            body: body,
            tag: PLUGIN_ID + ':' + kind + ':' + (state.lastSession || ''),
            silent: false,
          })
          try {
            n.onclick = function () {
              try { window.focus() } catch (err) {}
              try { n.close() } catch (err) {}
            }
          } catch (err) {}
          // 系统通知有时限，几秒后自己收掉，避免堆积
          if (force) {
            try { window.setTimeout(function () { try { n.close() } catch (err) {} }, 4000) } catch (err) {}
          }
          return true
        } catch (err) {
          return false
        }
      }

      /** 第一次真实手势时解锁自动播放，并补播被挡下的那一次。 */
      function unlock() {
        try {
          var ctx = ensureAudio()
          if (ctx && ctx.state === 'running' && ctxBlocked) {
            ctxBlocked = false
            var s = pendingSound
            pendingSound = null
            // 补播是用户手势触发的，此时不该再被「应用在前台运行时不提示」挡掉
            if (s) play(s, { force: true })
          }
        } catch (err) {}
      }

      var gestures = ['pointerdown', 'keydown', 'touchstart']
      for (var gi = 0; gi < gestures.length; gi++) {
        try { window.addEventListener(gestures[gi], unlock, { passive: true, capture: true }) }
        catch (err) { try { window.addEventListener(gestures[gi], unlock, true) } catch (e2) {} }
      }

      // ------------------------------------------------------------ 网络
      function fetchJson(url, opts) {
        var o = { cache: 'no-store', credentials: 'same-origin' }
        if (opts) for (var k in opts) o[k] = opts[k]
        return window.fetch(url, o).then(function (r) {
          if (!r || !r.ok) throw new Error('HTTP ' + (r ? r.status : '?'))
          return r.json()
        })
      }

      function refreshSettings() {
        return fetchJson(ROUTE + '/settings.json').then(function (d) {
          if (disposed) return
          set({ settings: d.settings, muted: !!d.muted, ready: true, error: '' })
          if (masterGain) { try { masterGain.gain.value = volumeOf() } catch (err) {} }
        }).then(null, function (e) {
          if (!disposed) set({ error: '读取设置失败：' + (e && e.message ? e.message : e) })
        })
      }

      function refreshSounds() {
        return fetchJson(ROUTE + '/sounds.json').then(function (d) {
          if (disposed) return
          var custom = Array.isArray(d.custom) ? d.custom : []
          urlCache = {}
          for (var i = 0; i < custom.length; i++) {
            if (custom[i].url) urlCache[custom[i].id.replace(/^custom:/, '')] = custom[i].url
          }
          set({ sounds: { builtin: d.builtin || [], custom: custom } })
        }).then(null, function (e) {})
      }

      function saveSettings(patch) {
        // 乐观更新：先改本地，失败再回滚重取
        var prev = state.settings
        var next = mergeSettings(prev, patch)
        set({ settings: next })
        return fetchJson(ROUTE + '/settings.json', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        }).then(function (d) {
          if (!disposed && d && d.settings) set({ settings: d.settings })
          if (masterGain) { try { masterGain.gain.value = volumeOf() } catch (err) {} }
        }).then(null, function (e) {
          if (disposed) return
          set({ settings: prev, error: '保存失败：' + (e && e.message ? e.message : e) })
        })
      }

      function setMuted(muted) {
        set({ muted: !!muted })
        return fetchJson(ROUTE + '/mute.json', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ muted: !!muted }),
        }).then(function (d) {
          if (!disposed && d && typeof d.muted === 'boolean') set({ muted: d.muted })
        }).then(null, function () {})
      }

      function toggleMuted() { return setMuted(!state.muted) }

      function uploadSound(file) {
        return new Promise(function (resolve, reject) {
          var reader = new window.FileReader()
          reader.onerror = function () { reject(new Error('读取文件失败')) }
          reader.onload = function () {
            var result = String(reader.result || '')
            var comma = result.indexOf(',')
            var b64 = comma >= 0 ? result.slice(comma + 1) : result
            fetchJson(ROUTE + '/audio', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                name: file.name ? file.name.replace(/\.[^.]+$/, '') : '自定义音效',
                mime: file.type || 'audio/mpeg',
                dataBase64: b64,
              }),
            }).then(function (d) {
              return refreshSounds().then(function () { resolve(d && d.sound) })
            }).then(null, reject)
          }
          reader.readAsDataURL(file)
        })
      }

      function deleteSound(id) {
        var raw = String(id || '').replace(/^custom:/, '')
        return fetchJson(ROUTE + '/audio/' + encodeURIComponent(raw), { method: 'DELETE' })
          .then(function () { return refreshSounds() })
          .then(null, function (e) { set({ error: '删除失败：' + (e && e.message ? e.message : e) }) })
      }

      // ------------------------------------------------------------ 轮询
      function poll() {
        if (disposed) return
        fetchJson(ROUTE + '/state').then(function (st) {
          if (disposed || !st) return
          var seq = Number(st.seq) || 0
          // 顺带同步静音/模式：多标签页或别处改过，这里要跟上
          if (typeof st.muted === 'boolean' && st.muted !== state.muted) set({ muted: st.muted })
          // 自动批准名单：和 muted 一样每轮无条件同步，图标据此显示红/蓝
          if (Array.isArray(st.autoApprove)) {
            var apKey = st.autoApprove.join(',')
            if (apKey !== state.autoApproveKey) set({ autoApprove: st.autoApprove, autoApproveKey: apKey })
          }
          if (st.mode && state.settings && st.mode !== state.settings.mode) {
            set({ settings: mergeSettings(state.settings, { mode: st.mode }) })
          }
          if (!state.primed) {
            // 首次只对齐水位：刷新页面不该把旧通知再提示一遍
            state.primed = true
            state.lastSeq = seq
            return
          }
          if (seq <= state.lastSeq) return
          state.lastSeq = seq
          // 记下会话信息，系统通知里带上它好分辨是哪个会话
          if (st.title) state.lastTitle = String(st.title)
          if (st.session) state.lastSession = String(st.session)
          if (st.kind) state.lastKind = String(st.kind)
          // 宿主已经把「该不该提示」判好了，这里只认 sound / notify
          if (st.sound && st.sound !== 'none') play(st.sound)
          if (st.notify === true && st.kind) notifySystem(st.kind, false)
        }).then(null, function () {})
      }

      function start() {
        refreshSettings().then(refreshSounds).then(function () {
          if (disposed) return
          set({ notifyPermission: permission() })
          poll()
          timer = window.setInterval(poll, POLL_MS)
        })
      }

      function dispose() {
        disposed = true
        if (timer) { window.clearInterval(timer); timer = null }
        for (var i = 0; i < gestures.length; i++) {
          try { window.removeEventListener(gestures[i], unlock, true) } catch (err) {}
        }
        try { if (audioCtx && audioCtx.close) audioCtx.close() } catch (err) {}
        audioCtx = null
        masterGain = null
        listeners.clear()
      }

      return {
        state: state,
        subscribe: subscribe,
        emit: emit,
        set: set,
        start: start,
        dispose: dispose,
        play: play,
        unlock: unlock,
        refreshSettings: refreshSettings,
        refreshSounds: refreshSounds,
        saveSettings: saveSettings,
        setMuted: setMuted,
        toggleMuted: toggleMuted,
        uploadSound: uploadSound,
        deleteSound: deleteSound,
        notifySystem: notifySystem,
        requestPermission: requestPermission,
        notificationsSupported: notificationsSupported,
        permission: permission,
      }
    }

    function mergeSettings(base, patch) {
      var out = {
        mode: base && base.mode ? base.mode : 'on',
        volume: base && typeof base.volume === 'number' ? base.volume : 0.6,
        muteWhenFocused: !!(base && base.muteWhenFocused),
        events: {},
        system: { enabled: !!(base && base.system && base.system.enabled), events: {} },
      }
      var kinds = ['done', 'question', 'approval', 'error', 'plan']
      for (var i = 0; i < kinds.length; i++) {
        var k = kinds[i]
        var b = base && base.events && base.events[k] ? base.events[k] : {}
        out.events[k] = { on: b.on !== false, sound: b.sound || ('default:' + k) }
        var sb = base && base.system && base.system.events ? base.system.events[k] : undefined
        // 默认与宿主 defaultSettings 保持一致：
        // 需要你回答 / 需要你授权 / 任务完成 三类弹，error 不弹
        out.system.events[k] = typeof sb === 'boolean' ? sb : (k !== 'error')
      }
      if (!patch || typeof patch !== 'object') return out
      if (patch.mode) out.mode = patch.mode
      if (typeof patch.volume === 'number') out.volume = Math.min(1, Math.max(0, patch.volume))
      if (typeof patch.muteWhenFocused === 'boolean') out.muteWhenFocused = patch.muteWhenFocused
      if (patch.events) {
        for (var j = 0; j < kinds.length; j++) {
          var kk = kinds[j]
          var p = patch.events[kk]
          if (!p || typeof p !== 'object') continue
          if (typeof p.on === 'boolean') out.events[kk].on = p.on
          if (typeof p.sound === 'string' && p.sound) out.events[kk].sound = p.sound
        }
      }
      if (patch.system && typeof patch.system === 'object') {
        if (typeof patch.system.enabled === 'boolean') out.system.enabled = patch.system.enabled
        if (patch.system.events && typeof patch.system.events === 'object') {
          for (var s = 0; s < kinds.length; s++) {
            var sk = kinds[s]
            if (typeof patch.system.events[sk] === 'boolean') out.system.events[sk] = patch.system.events[sk]
          }
        }
      }
      return out
    }

    // ============================================================ 共享 hooks
    function useRuntime() {
      var pair = React.useState(0)
      var bump = pair[1]
      React.useEffect(function () {
        if (!runtime) return undefined
        var off = runtime.subscribe(function () { bump(function (n) { return n + 1 }) })
        return off
      }, [])
      return runtime
    }

    // 事件元数据与模式选项提到模块作用域：两个组件（摘要行 / 设置面板）共用。
    var MODE_OPTIONS = [
      { id: 'on', label: '开启提醒', hint: '所有事件均提醒' },
      { id: 'off', label: '关闭提醒', hint: '所有事件均不提醒' },
      { id: 'smart', label: '智能判断', hint: '与小鲸鱼挂件协助提醒（未开启事件由本插件提醒）' },
    ]

    function modeLabelOf(mode) {
      for (var i = 0; i < MODE_OPTIONS.length; i++) {
        if (MODE_OPTIONS[i].id === mode) return MODE_OPTIONS[i].label
      }
      return MODE_OPTIONS[0].label
    }
    function modeHintOf(mode) {
      for (var i = 0; i < MODE_OPTIONS.length; i++) {
        if (MODE_OPTIONS[i].id === mode) return MODE_OPTIONS[i].hint
      }
      return MODE_OPTIONS[0].hint
    }

    // ============================================ 官方风格下拉（自绘，零依赖）
    /**
     * 单选下拉。外观**逐条对齐**官方 Menu（`Menu.module.css`）：
     *   · 触发器：药丸按钮（同官方 Pill 的尺寸观感）
     *   · 卡片：padding 4px、radius-lg、prominent 立体阴影、菜单材质底色
     *   · 选项行：min-height 34px / padding 6px 8px / radius-md / 13px 文字
     *   · hover 用 interactive-bg-hover；**选中项不打底色，而是在右侧打勾**
     *     （官方 `.selected{background:transparent}` + 尾部 check 就是这么设计的）
     *
     * 之前这里在拿不到官方组件时退回原生 <select>，弹层是操作系统的蓝色高亮列表，
     * 和官方完全是两种东西 —— 现在改成自绘，任何宿主下都是同一个样子。
     *
     * @param props.items     [{ id, label }]
     * @param props.value     当前选中 id
     * @param props.onChange  (id) => void
     */
    function Dropdown(props) {
      var openPair = React.useState(false)
      var open = openPair[0]
      var setOpen = openPair[1]
      var rootRef = React.useRef(null)
      var items = props.items || []
      var current = null
      for (var i = 0; i < items.length; i++) if (items[i].id === props.value) current = items[i]

      // 展开期间才挂全局监听：点外面收起
      React.useEffect(function () {
        if (!open) return undefined
        function onDown(e) {
          var el = rootRef.current
          var t = e && e.target
          if (el && t && el.contains && el.contains(t)) return
          setOpen(false)
        }
        try { document.addEventListener('mousedown', onDown) } catch (err) {}
        return function () {
          try { document.removeEventListener('mousedown', onDown) } catch (err) {}
        }
      }, [open])

      var rows = []
      for (var j = 0; j < items.length; j++) {
        rows.push(h('button', {
          key: items[j].id,
          className: 'nl-ddItem',
          type: 'button',
          role: 'option',
          'aria-selected': items[j].id === props.value ? 'true' : 'false',
          onClick: (function (id) {
            return function () {
              setOpen(false)
              if (id !== props.value) props.onChange(id)
            }
          })(items[j].id),
        },
          h('span', { className: 'nl-ddItemLabel' }, items[j].label),
          items[j].id === props.value ? h(SvgIcon, { name: 'check', size: 14, className: 'nl-ddCheck' }) : null,
        ))
      }

      return h('div', {
        className: 'nl-dd' + (props.className ? ' ' + props.className : ''),
        ref: rootRef,
        // Esc 只收起这一层：stopPropagation 挡住冒泡，设置弹窗那层就不会跟着关。
        // 官方 Menu 也是「只有最上层响应 Esc」的语义（靠 modal layer 栈）。
        onKeyDown: function (e) {
          if (e && e.key === 'Escape' && open) {
            try { e.stopPropagation() } catch (err) {}
            try { e.preventDefault() } catch (err) {}
            setOpen(false)
          }
        },
      },
        h('button', {
          className: 'nl-ddTrigger',
          type: 'button',
          disabled: !!props.disabled,
          title: props.title,
          'aria-haspopup': 'listbox',
          'aria-expanded': open ? 'true' : 'false',
          onClick: function () { setOpen(!open) },
        },
          h('span', { className: 'nl-ddLabel' }, current ? current.label : (props.placeholder || '请选择')),
          h(SvgIcon, { name: 'chevronDown', size: 14, strokeWidth: 1.3 }),
        ),
        open ? h('div', { className: 'nl-ddCard', role: 'listbox' }, rows) : null,
      )
    }

    /**
     * 图标动作按钮（无文字）—— 播放与齿轮共用同一个实现。
     *
     * 规格统一，避免两个按钮长得不一样：28×28 方形、28px 高度、16px 图标槽、
     * 常规色 label-secondary、hover 转 label-primary + 浅底（同官方 Modal 关闭键）。
     */
    function IconAction(props) {
      return h('button', {
        className: 'nl-iconbtn',
        type: 'button',
        title: props.title,
        'aria-label': props.title,
        onClick: props.onClick,
      }, h(SvgIcon, { name: props.icon, size: 16, strokeWidth: ICON_MEDIUM_STROKE }))
    }

    /** 试听按钮：与齿轮同规格的图标动作。 */
    function PreviewButton(props) {
      return h(IconAction, {
        title: props.title || '试听',
        icon: 'play',
        onClick: props.onClick,
      })
    }

    /**
     * 齿轮按钮：打开独立设置界面。
     * 用官方 IconSettingsOutline 的 Medium 笔画（1.3px）——就是侧边栏
     * 「通用设置」那一行用的同一个图标，两处外观完全一致。
     */
    function GearButton(props) {
      return h(IconAction, {
        title: props.title || '设置',
        icon: 'settings',
        onClick: props.onClick,
      })
    }

    /**
     * 开关。自绘并**照抄官方 Switch 的规格**（`Switch.module.css`）：
     * 36×20 胶囊轨道、2px 内边距、16×16 圆形滑块、选中 16px 位移；
     * 关 = border-l3 底 + switch-thumb 滑块，开 = brand-primary 底 + 白滑块。
     * 用 `role="switch"` + `aria-checked`，和官方一样让语义与视觉来自同一个状态。
     */
    function Toggle(props) {
      return h('button', {
        className: 'nl-switch',
        type: 'button',
        role: 'switch',
        'aria-checked': props.checked ? 'true' : 'false',
        disabled: !!props.disabled,
        title: props.title,
        'aria-label': props.label || props.title || '开关',
        onClick: function () { props.onChange(!props.checked) },
      }, h('span', { className: 'nl-thumb' }))
    }

    /**
     * 一行设置（官方 Setting-Cell 模式）：左边标题 + 可选说明，右边控件，行间发丝线。
     * 与「通用设置」里「权限 / 语言 / 字号大小」那些行同构 —— 界面统一性的关键。
     */
    function SettingRow(props) {
      return h('div', { className: 'nl-srow' },
        h('div', { className: 'nl-srowText' },
          h('div', { className: 'nl-srowTitle' }, props.title),
          props.desc ? h('div', { className: 'nl-srowDesc' }, props.desc) : null,
        ),
        h('div', { className: 'nl-srowCtl' }, props.children),
      )
    }

    /**
     * 承载独立设置界面的容器。
     *
     * 为什么不用官方 primitives 的 `Modal`：它是 **380px 窄卡片**
     * （`.dialog{width:min(380px,100%)}`），而设置类界面在 DSH 里用的是
     * 800×800 的面板（见 ui-settings-general 的 `.panel`）。两者宽高比完全不同，
     * 塞进去既不像官方、内容也会被压扁。
     *
     * 所以这里自绘 overlay + sheet，但**尺寸与视觉 token 逐条照抄官方设置面板**，
     * 外观与「通用设置」那个窗口一致；关闭由我们自己接管（点 X / 点遮罩 / Esc 都能关），
     * 不依赖嵌套弹层的内部行为。
     */
    function Panel(props) {
      // Esc 关闭：只在打开期间挂 document 监听，卸载即摘掉
      React.useEffect(function () {
        function onKey(e) {
          if (e && e.key === 'Escape' && !e.shiftKey) {
            try { e.preventDefault() } catch (err) {}
            props.onClose()
          }
        }
        try { document.addEventListener('keydown', onKey) } catch (err) {}
        return function () {
          try { document.removeEventListener('keydown', onKey) } catch (err) {}
        }
      }, [])

      if (props.inline) {
        return h('div', { className: 'nl-inline' },
          h('div', { className: 'nl-sheetBody' }, props.children),
        )
      }
      return h('div', { className: 'nl-overlay', role: 'presentation' },
        h('div', {
          className: 'nl-mask',
          'aria-hidden': 'true',
          onClick: function () { props.onClose() },
        }),
        h('div', {
          className: 'nl-sheet',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': props.title,
        },
          h('div', { className: 'nl-sheetHead' },
            h('h2', { className: 'nl-sheetTitle' }, props.title),
            h('button', {
              className: 'nl-close',
              type: 'button',
              'aria-label': '关闭',
              title: '关闭',
              onClick: function () { props.onClose() },
            }, h(SvgIcon, { name: 'close', size: 16 })),
          ),
          h('div', { className: 'nl-sheetBody' }, props.children),
          props.footer ? h('div', { className: 'nl-sheetFoot' }, props.footer) : null,
        ),
      )
    }

    // ================================================== 独立设置界面（齿轮打开）
    function SettingsPanel(props) {
      var rt = props.rt
      var s = rt.state
      var settings = s.settings
      var fileRef = React.useRef(null)
      var msgPair = React.useState('')
      var msg = msgPair[0]
      var setMsg = msgPair[1]
      if (!settings) return null

      var sys = settings.system || { enabled: false, events: {} }

      function setEvent(kind, patch) {
        var ev = {}
        ev[kind] = patch
        rt.saveSettings({ events: ev })
      }

      // 声音候选：内置 + 自定义
      var options = []
      for (var i = 0; i < s.sounds.builtin.length; i++) {
        options.push({ id: s.sounds.builtin[i].id, label: s.sounds.builtin[i].name })
      }
      for (var j = 0; j < s.sounds.custom.length; j++) {
        options.push({ id: s.sounds.custom[j].id, label: '自定义 · ' + s.sounds.custom[j].name })
      }
      function valueOf(kind) {
        var cur = settings.events[kind].sound
        for (var k = 0; k < options.length; k++) if (options[k].id === cur) return cur
        // 选中的自定义音已被删除 → 回落默认，避免下拉显示空白
        return 'default:' + kind
      }

      var perm = s.notifyPermission || 'default'
      var permText = perm === 'granted' ? '已开启'
        : perm === 'denied' ? '已拒绝，需在系统设置中恢复'
          : perm === 'unsupported' ? '当前环境不支持'
            : '未开启'

      var eventRows = EVENT_META.map(function (meta) {
        var ev = settings.events[meta.kind]
        return h(SettingRow, { key: meta.kind, title: meta.label },
          h(Toggle, {
            checked: ev.on !== false,
            disabled: settings.mode === 'off',
            label: meta.label,
            title: settings.mode === 'off' ? '模式为「关闭提醒」时不可单独开启' : '是否提醒',
            onChange: function (v) { setEvent(meta.kind, { on: v }) },
          }),
          h(Dropdown, {
            items: options,
            value: valueOf(meta.kind),
            disabled: settings.mode === 'off' || ev.on === false,
            title: '选择声音',
            align: 'end',
            onChange: function (id) {
              setEvent(meta.kind, { sound: id })
              // 换完立刻试听，不用再去点播放按钮确认选对了
              rt.play(id, { force: true })
            },
          }),
          h(PreviewButton, {
            title: '试听',
            onClick: function () { rt.play(valueOf(meta.kind), { force: true }) },
          }),
        )
      })

      // 系统通知只保留总开关（按需简化）：哪些事件弹由宿主默认值决定，
      // 不在界面上再暴露逐事件开关。
      var customLines = []
      for (var c = 0; c < s.sounds.custom.length; c++) {
        var item = s.sounds.custom[c]
        customLines.push(h('div', { className: 'nl-custom', key: item.id },
          h('span', { className: 'nl-customname' }, item.name),
          h('span', null, Math.max(1, Math.round(item.bytes / 1024)) + ' KB'),
          h('button', {
            className: 'nl-x',
            type: 'button',
            onClick: function () {
              rt.deleteSound(item.id).then(function () { setMsg('已删除「' + item.name + '」') })
            },
          }, '删除'),
        ))
      }

      // 注意：模式不在这里 —— 它已经在「通用设置」那一行（二级页面）上显示了，
      // 弹窗里重复一份只会让人怀疑两处会不会不同步。
      return h(Panel, { title: '声音提醒设置', inline: props.inline, onClose: props.onClose },
        h('div', { className: 'nl-panel' },
          // —— 提醒 ——
          h('div', { className: 'nl-pSection' }, '提醒'),
          h('div', { className: 'nl-pGroup' }, eventRows),
          h('div', { className: 'nl-pGroup' },
            h(SettingRow, { title: '音量' },
              h('input', {
                className: 'nl-range',
                type: 'range', min: 0, max: 1, step: 0.05,
                value: settings.volume,
                title: '音量',
                onChange: function (e) { rt.saveSettings({ volume: Number(e.target.value) }) },
              }),
              h('span', { className: 'nl-volv' }, Math.round(settings.volume * 100) + '%'),
            ),
            h(SettingRow, {
              title: '前台运行时不提醒',
              desc: '仅在后台运行时提醒',
            },
              h(Toggle, {
                checked: !!settings.muteWhenFocused,
                label: '前台运行时不提醒',
                title: '仅在后台运行时提醒',
                onChange: function (v) { rt.saveSettings({ muteWhenFocused: v }) },
              }),
            ),
          ),

          // —— 系统通知 ——（只保留总开关）
          h('div', { className: 'nl-pSection' }, '系统通知'),
          h('div', { className: 'nl-pGroup' },
            h(SettingRow, {
              title: '系统通知',
              desc: '需要回答 / 授权 / 任务完成时 系统通知 · 权限：' + permText,
            },
              h(Toggle, {
                checked: !!sys.enabled,
                label: '系统通知',
                title: '通过系统通知提醒',
                onChange: function (v) {
                  rt.saveSettings({ system: { enabled: v } })
                  // 打开总开关时顺手申请权限（必须在用户手势里发起）
                  if (v && perm !== 'granted') {
                    rt.requestPermission().then(function (r) {
                      setMsg(r === 'granted' ? '已开启通知权限' : '未获得通知权限，系统通知将无法使用')
                    })
                  }
                },
              }),
            ),
          ),

          // 逐事件：总开关之外再让你挑哪些事件真的弹
          h('div', { className: 'nl-pSection' }, '系统通知 · 逐事件'),
          h('div', { className: 'nl-pGroup' },
            ['done', 'question', 'approval', 'error', 'plan'].map(function (k) {
              var names = { done: '任务完成', question: '需要你回答', approval: '需要你授权', error: '运行出错', plan: '计划待审批' }
              return h(SettingRow, { key: k, title: names[k], desc: '系统通知 · ' + names[k] },
                h(Toggle, {
                  checked: sys.events && sys.events[k] !== false,
                  label: names[k],
                  title: '系统通知：' + names[k],
                  onChange: function (v) {
                    var ev = {}
                    ev[k] = v
                    rt.saveSettings({ system: { events: ev } })
                  },
                }),
              )
            }),
          ),

          // —— 自定义音频 ——
          h(WhaleSection),

          h('div', { className: 'nl-pSection' }, '自定义音频'),
          h('div', { className: 'nl-pGroup' },
            h(SettingRow, {
              title: '上传音频',
              desc: 'mp3 / wav / ogg / m4a，单个 ≤ 2MB',
            },
              h('button', {
                className: 'nl-btn',
                type: 'button',
                onClick: function () { if (fileRef.current) fileRef.current.click() },
              }, '选择文件'),
              h('input', {
                ref: fileRef,
                type: 'file',
                accept: 'audio/*',
                style: { display: 'none' },
                onChange: function (e) {
                  var f = e.target.files && e.target.files[0]
                  if (!f) return
                  setMsg('正在上传…')
                  rt.uploadSound(f).then(function (sound) {
                    setMsg(sound ? '已添加「' + sound.name + '」，可在上方声音列表中选择' : '已添加')
                  }).then(null, function (err) {
                    setMsg('上传失败：' + (err && err.message ? err.message : err))
                  })
                  e.target.value = ''
                },
              }),
            ),
            customLines.length
              ? h(SettingRow, { title: '已上传', desc: '删除后，使用该项的事件将回落到默认声音' },
                h('div', { className: 'nl-customs' }, customLines))
              : null,
          ),

          (msg || s.error) ? h('div', { className: 'nl-msg' }, msg || s.error) : null,
        ),
      )
    }

    // ================================== 通用设置里的摘要行（模式 + 试听 + 齿轮）
    function SoundRow() {
      var rt = useRuntime()
      var openPair = React.useState(false)
      var panelOpen = openPair[0]
      var setPanelOpen = openPair[1]
      if (!rt) return null
      var s = rt.state
      var settings = s.settings

      if (!settings) {
        return h('div', { className: 'nl-row' },
          h('div', { className: 'nl-title' }, h('span', { className: 'nl-titleIcon', 'aria-hidden': 'true' }, '🔊'), '声音提醒'),
          h('div', { className: 'nl-hint' }, s.error || '正在读取设置…'),
        )
      }

      var doneSound = settings.events.done.sound

      return h('div', { className: 'nl-row' },
        h('div', { className: 'nl-head' },
          h('div', { className: 'nl-title' }, h('span', { className: 'nl-titleIcon', 'aria-hidden': 'true' }, '🔊'), '声音提醒'),
          h(Dropdown, {
            items: MODE_OPTIONS.map(function (m) { return { id: m.id, label: m.label } }),
            value: settings.mode,
            className: 'nl-mode',
            title: modeHintOf(settings.mode),
            align: 'end',
            onChange: function (m) { rt.saveSettings({ mode: m }) },
          }),
          h(PreviewButton, {
            title: '试听',
            onClick: function () { rt.play(doneSound, { force: true }) },
          }),
          h(GearButton, {
            title: '声音提醒设置',
            onClick: function () { setPanelOpen(true) },
          }),
        ),
        h('div', { className: 'nl-hint' }, modeHintOf(settings.mode)),
        panelOpen ? h(SettingsPanel, { rt: rt, onClose: function () { setPanelOpen(false) } }) : null,
      )
    }

    // ================================================= 对话输入框左下角喇叭
    function MuteButton() {
      var rt = useRuntime()
      if (!rt) return null
      var muted = rt.state.muted
      var kids = [
        h('path', { key: 'body', d: 'M3 9v6h4l5 4V5L7 9H3z', fill: 'currentColor' }),
      ]
      if (muted) {
        kids.push(h('path', {
          key: 'x', d: 'M16 9l5 5M21 9l-5 5',
          stroke: 'currentColor', strokeWidth: 1.8, fill: 'none', strokeLinecap: 'round',
        }))
      } else {
        kids.push(h('path', {
          key: 'w1', d: 'M15.5 8.6a4.6 4.6 0 010 6.8',
          stroke: 'currentColor', strokeWidth: 1.8, fill: 'none', strokeLinecap: 'round',
        }))
        kids.push(h('path', {
          key: 'w2', d: 'M18.2 6a8.2 8.2 0 010 12',
          stroke: 'currentColor', strokeWidth: 1.8, fill: 'none', strokeLinecap: 'round',
        }))
      }
      var label = muted ? '已关闭提示音' : '已开启提示音'
      return h('button', {
        className: 'nl-mute',
        type: 'button',
        'data-muted': muted ? '1' : '0',
        title: label,
        'aria-label': label,
        onClick: function () { rt.toggleMuted() },
      }, h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', 'aria-hidden': 'true' }, kids))
    }

    // ============================================ 自动审批：外围闪电 + 弹窗两灯
    /**
     * 外围那颗闪电仍然实时显示自动审批状态（开=实心蓝，关=描边+斜杠红），
     * 但点击不再直接开关，而是弹出两颗小闪电：
     *   左「闪电+横线」= 仅本轮（会话键，任务结束自动熄灭）
     *   右「闪电+圆圈」= 始终（default 键，不随任务结束复位）
     * 两灯互斥、选中蓝、未选中灰白、点已选中的那颗即取消。
     * 唯一裁决在宿主的 autoApprove.setMode，这里只发意图 + 1.2 秒乐观值后回读。
     */
    var AA_BOLT = 'M13 2L4 14h6l-1 8 9-12h-6l1-8z'
    var AA_CSS = [
      '.nl-aaWrap{position:relative;display:inline-flex;align-items:center}',
      '.nl-aaPopup{position:absolute;bottom:calc(100% + 6px);left:0;z-index:70;display:flex;gap:6px;padding:6px;border-radius:10px;',
      'background:var(--dsw-alias-bg-elevated,#fff);border:1px solid var(--dsw-alias-border-subtle,rgba(127,127,127,.28));',
      'box-shadow:0 8px 24px rgba(0,0,0,.18)}',
      '.nl-aaItem{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;padding:0;border:none;',
      'border-radius:8px;background:transparent;cursor:pointer;color:var(--dsw-alias-text-secondary,#8a8f98);',
      'transition:background .12s,color .12s}',
      '.nl-aaItem:hover{background:var(--dsw-alias-interactive-bg-hover)}',
      '.nl-aaItem[data-on="1"]{color:#2b7fff}',
    ].join('')

    /** 宿主名单 + 会话 → 三态。与宿主 autoApprove.modeOf 同构：始终优先。 */
    function aaModeOf(sid, list) {
      if (!Array.isArray(list)) return 'off'
      if (list.indexOf('default') >= 0) return 'always'
      if (sid && list.indexOf(sid) >= 0) return 'once'
      return 'off'
    }

    /**
     * 一种图标，三处用：弹窗里的两颗，以及外围那颗（跟随选中态）。
     * 只此一份路径，避免弹窗与外围各写一套、改一处忘一处。
     * @param {'off'|'once'|'always'} kind
     * @returns {Array} SVG 子元素
     */
    function aaGlyph(kind) {
      var boltOutline = h('path', { key: 'bolt', d: AA_BOLT, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinejoin: 'round' })
      if (kind === 'once') {
        return [
          boltOutline,
          h('path', { key: 'bar', d: 'M2.5 12.4h19', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
        ]
      }
      if (kind === 'always') {
        return [
          h('circle', { key: 'ring', cx: 12, cy: 12, r: 9, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7 }),
          h('g', { key: 'bolt', transform: 'translate(6 6) scale(0.5)' },
            h('path', { d: AA_BOLT, fill: 'none', stroke: 'currentColor', strokeWidth: 3.2, strokeLinejoin: 'round' })),
        ]
      }
      // 关闭：描边闪电 + 斜杠，与改动前的观感一致
      return [
        boltOutline,
        h('path', { key: 'slash', d: 'M4 4l16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }),
      ]
    }

    /** 弹窗本体：左右两颗小闪电。 */
    function AutoApprovePopup(props) {
      var mode = props.mode
      function item(key, title, glyphs) {
        var on = mode === key
        return h('button', {
          key: key,
          type: 'button',
          className: 'nl-aaItem',
          role: 'menuitemradio',
          'aria-checked': on ? 'true' : 'false',
          'data-on': on ? '1' : '0',
          title: title,
          'aria-label': title,
          onClick: function (ev) { ev.stopPropagation(); props.onPick(key) },
        }, h('svg', { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' }, glyphs))
      }
      var onceGlyphs = aaGlyph('once')
      var alwaysGlyphs = aaGlyph('always')
      return h('div', { className: 'nl-aaPopup', role: 'menu' },
        item('once', '仅本轮自动批准（点一次，任务结束自动关）', onceGlyphs),
        item('always', '始终自动批准（不随任务结束关闭）', alwaysGlyphs),
      )
    }

    /** 输入框左下角的外围闪电。 */
    function AutoApproveButton(props) {
      var sid = props && props.sessionId ? String(props.sessionId) : ''
      var rt = soundMod && soundMod.useRuntime ? soundMod.useRuntime() : null
      var hostList = rt && rt.state && Array.isArray(rt.state.autoApprove) ? rt.state.autoApprove : []
      var hostMode = aaModeOf(sid, hostList)
      // null = 跟随宿主；点击后短暂用本地乐观值，之后回读宿主
      var pair = React.useState(null)
      var optimistic = pair[0]
      var mode = optimistic === null ? hostMode : optimistic
      var setMode = pair[1]
      var openPair = React.useState(false)
      var open = openPair[0]
      var setOpen = openPair[1]
      var wrap = React.useRef(null)

      // 点外部 / Esc 关闭弹窗：open 变化时重挂，卸载时成对摘掉，避免 HMR 叠监听器
      React.useEffect(function () {
        if (!open) return undefined
        function onDown(ev) {
          var el = wrap.current
          if (el && ev.target && el.contains(ev.target)) return
          setOpen(false)
        }
        function onKey(ev) { if (ev.key === 'Escape') setOpen(false) }
        document.addEventListener('mousedown', onDown, true)
        document.addEventListener('keydown', onKey, true)
        return function () {
          document.removeEventListener('mousedown', onDown, true)
          document.removeEventListener('keydown', onKey, true)
        }
      }, [open])

      // 乐观值只在「宿主名单真的变成目标态」时松开。原来的固定 600ms 清除会在下一次
      // /state 轮询（900ms）之前回弹，看起来就是「始终」永远关不掉 —— 根因在宿主 setMode('off')，
      // 这段只负责不再提前回弹；4s 兜底防止宿主异常时图标永久错位。
      React.useEffect(function () {
        if (optimistic === null) return undefined
        if (optimistic === hostMode) { setMode(null); return undefined }
        var t = window.setTimeout(function () { setMode(null) }, 4000)
        return function () { window.clearTimeout(t) }
      }, [optimistic, hostMode])

      if (!sid) return null

      function pick(next) {
        var target = mode === next ? 'off' : next
        setMode(target)
        setOpen(false)
        // 不在这里定时回退：等 /state 里宿主名单真的变成 target 再松开乐观值（见上面的 effect）
        fetch(AUTO_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ session: sid, mode: target }),
        }).then(function (r) { return r.ok ? r.json() : null })
          .then(function (d) {
            if (d && d.mode) setMode(d.mode === 'off' ? 'off' : d.mode)
            // 同理：不回退；宿主返回的 mode 已经是权威值
          })
          .catch(function () { setMode(null) })
      }

      var label = mode === 'always'
        ? '自动审批：始终开启（点击选择）'
        : mode === 'once'
          ? '自动审批：仅本轮开启（点击选择）'
          : '自动审批：关闭（点击选择）'

      return h('span', { className: 'nl-aaWrap', ref: wrap },
        h('button', {
          className: 'nl-autoapprove',
          type: 'button',
          'data-on': mode === 'off' ? '0' : '1',
          'aria-haspopup': 'menu',
          'aria-expanded': open ? 'true' : 'false',
          title: label,
          'aria-label': label,
          onClick: function () { setOpen(!open) },
        }, h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
          // 外围图标 = 内层选中的那颗；关闭时是描边闪电 + 斜杠
          aaGlyph(mode))),
        open ? h(AutoApprovePopup, { mode: mode, onPick: pick }) : null,
      )
    }
    // ================================================================= apply
    var disposers = []
    var styleOff = null

    function apply(ctx) {
      // 代发 /plan off 要用到 remote.commands；拿不到就让按钮降级为只存开关
      try { remoted = ctx.get('remote') } catch (err) { remoted = null }
      // 幂等：HMR / 重复 apply 时先把上一个实例拆干净，避免定时器叠加
      if (runtime) {
        try { runtime.dispose() } catch (err) {}
        runtime = null
      }

      // 注入样式（自建 <style>，带上插件标记便于清理与排查）
      try {
        if (!styleOff) {
          var tag = document.createElement('style')
          tag.setAttribute('data-plugin', PLUGIN_ID)
          tag.setAttribute('data-plugin-css', PLUGIN_ID + '/client.css')
          tag.textContent = CSS + '\n' + '.nl-autoapprove{border:none;background:transparent;color:var(--dsw-alias-state-danger-primary,#e5484d);cursor:pointer;padding:4px;border-radius:var(--dsw-radius-sm);display:inline-flex;align-items:center;line-height:1;transition:background .12s,color .12s}.nl-autoapprove:hover{background:var(--dsw-alias-interactive-bg-hover)}.nl-autoapprove[data-on="1"]{color:#2b7fff}.nl-autoapprove[data-on="0"]{color:var(--dsw-alias-state-danger-primary,#e5484d)}' + '\n' + AA_CSS
          document.head.appendChild(tag)
          styleOff = function () { try { tag.remove() } catch (err) {} }
        }
      } catch (err) {}

      runtime = createRuntime()

    var offStyle = styleOff
      ctx.effect(function () {
        return function () {
          for (var i = 0; i < disposers.length; i++) { try { disposers[i]() } catch (err) {} }
          disposers.length = 0
          if (runtime) { try { runtime.dispose() } catch (err) {} runtime = null }
          if (offStyle) { offStyle(); if (styleOff === offStyle) styleOff = null }
        }
      }, PLUGIN_ID + ': teardown')

      runtime.start()

      // ② 对话输入框左下角的临时静音按钮
      ctx.slots.inject('conversation.input.left', function () {
        return ctx.slots.register({
          name: 'conversation.input.left',
          id: PLUGIN_ID + '-mute',
          order: 10,
          inject: function () { return { api: runtime } },
        }, MuteButton)
      })

      // 自动批准开关：排在静音按钮后面
      ctx.slots.inject('conversation.input.left', function () {
        return ctx.slots.register({
          name: 'conversation.input.left',
          id: PLUGIN_ID + '-autoapprove',
          order: 6,
          inject: function (sessionId) { return { sessionId: sessionId } },
        }, AutoApproveButton)
      })

      // 调试入口：出问题时不用翻源码就能看状态、试听。
      // runtime 用 getter 暴露 —— 直接存快照会在 teardown 后留一个已释放的旧对象。
      try {
        window.__NOISY_LUO_SOUND__ = {
          version: '2.2.0',
          get runtime() { return runtime },
          get state() { return runtime ? runtime.state : null },
          play: function (id) { if (runtime) runtime.play(id, { force: true }) },
          mute: function (m) { if (runtime) runtime.setMuted(m !== false) },
          dispose: function () { if (runtime) runtime.dispose() },
        }
      } catch (err) {}
    }

    /**
     * 计划自动审批：三态说明 + 始终开关 + 出错自动续跑上限。
     *
     * 这一块只出现在 002 自己的设置页里（页签「计划自动审批」），判定全在宿主：
     * 这里读 GET /auto-approve，写入走同一路由的 mode / resumeLimit，不复制一份状态机。
     */
    function AutoApproveSection() {
      var p = React.useState(null)
      var st = p[0]
      var setSt = p[1]
      var lim = React.useState(null)
      var limit = lim[0]
      var setLimit = lim[1]

      React.useEffect(function () {
        fetch(AUTO_URL, { credentials: 'same-origin' })
          .then(function (r) { return r.ok ? r.json() : null })
          .then(function (d) {
            setSt(d && d.state ? d.state : null)
            setLimit(d && typeof d.resumeLimit === 'number' ? d.resumeLimit : null)
          })
          .catch(function () { setSt(null) })
      }, [])

      var always = !!(st && st['default'] === true)
      var onceCount = 0
      if (st && Array.isArray(st.enabled)) {
        for (var i = 0; i < st.enabled.length; i++) if (st.enabled[i] !== 'default') onceCount += 1
      }

      function saveAlways(v) {
        setSt(Object.assign({}, st || {}, { 'default': v }))
        fetch(AUTO_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ session: 'default', mode: v ? 'always' : 'off' }),
        }).catch(function () {})
      }

      function saveLimit(raw) {
        var n = Math.round(Number(raw))
        if (!isFinite(n)) return
        n = Math.max(0, Math.min(10, n))
        setLimit(n)
        fetch(AUTO_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ resumeLimit: n }),
        }).catch(function () {})
      }

      return h('div', null,
        h('div', { className: 'nl-pSection' }, '计划自动审批'),
        h('div', { className: 'nl-pGroup' },
          h(SettingRow, { title: '始终自动批准', desc: '等价于输入框那颗「闪电 + 圆圈」：计划评审一律自动通过，不随任务结束关闭。' },
            h(Toggle, {
              checked: always,
              label: '始终自动批准',
              title: '始终自动批准',
              onChange: saveAlways,
            })),
          h(SettingRow, { title: '仅本轮自动批准', desc: '等价于输入框那颗「闪电 + 横线」：在对话里点一次即可，任务结束自动复位，不在这里常开。' },
            h('span', { style: { opacity: 0.7 } }, onceCount > 0 ? ('当前 ' + onceCount + ' 个会话开启') : '未开启')),
        ),
        h('div', { className: 'nl-pSection' }, '出错自动续跑'),
        h('div', { className: 'nl-pGroup' },
          h(SettingRow, { title: '连续续跑上限', desc: '运行出错时点亮「仅本轮」并自动回一句「检测到错误，请继续任务。」；连续出错超过这个次数就只点灯、不再自动回复。0 = 关闭自动续跑。' },
            h('input', {
              type: 'number',
              min: 0,
              max: 10,
              step: 1,
              'aria-label': '连续续跑上限',
              style: { width: '64px', padding: '4px 6px', borderRadius: '6px', border: '1px solid var(--dsw-alias-border-subtle,rgba(127,127,127,.3))', background: 'transparent', color: 'inherit' },
              value: limit === null ? '' : String(limit),
              onChange: function (ev) { saveLimit(ev.target.value) },
            })),
        ),
      )
    }
    /** 小鲸鱼联动：显示每个事件现在由谁响。 */
    function WhaleSection() {
      var p = React.useState(null)
      var d = p[0]
      var setD = p[1]
      React.useEffect(function () {
        fetch('/luo-dsh002-notify/sound/whale', { credentials: 'same-origin' })
          .then(function (r) { return r.json() })
          .then(function (v) { setD(v) })
          .catch(function () { setD(null) })
      }, [])
      var names = { done: '任务完成', question: '需要你回答', approval: '需要你授权', error: '运行出错', plan: '计划待审批' }
      var rows = []
      if (d && d.events) {
        Object.keys(names).forEach(function (k) {
          var who = d.mode === 'off' ? '都不响' : (d.mode === 'smart' && d.events[k] === true ? '小鲸鱼' : '本插件')
          rows.push(h(SettingRow, { key: k, title: names[k], desc: '当前由：' + who }, h('span', { style: { opacity: 0.7 } }, who)))
        })
      }
      return h('div', null,
        h('div', { className: 'nl-pSection' }, '小鲸鱼联动'),
        h('div', { className: 'nl-pGroup' },
          h(SettingRow, { title: '检测状态', desc: d ? (d.installed ? '已检测到小鲸鱼挂件' : '未检测到小鲸鱼挂件') : '读取中…' },
            h('span', { style: { opacity: 0.7 } }, d ? (d.installed ? '已检测到' : '未检测到') : '—')),
          h(SettingRow, { title: '当前模式', desc: '智能判断时，小鲸鱼已经负责的事件本插件不重复提醒。' },
            h('span', { style: { opacity: 0.7 } }, d ? String(d.mode) : '—')),
        ),
        h('div', { className: 'nl-pSection' }, '逐事件归属'),
        h('div', { className: 'nl-pGroup' }, rows.length ? rows : '读取中…'),
      )
    }

    exports.SettingsPage = function () {
      var rt = useRuntime()
      if (!rt) return null
      return h(SettingsPanel, { rt: rt, inline: true })
    }
    exports.useRuntime = useRuntime
    // 合并层把这块放进 002 自己的设置页（页签「计划自动审批」）。
    /**
     * 任务完成后睡眠：开关、倒计时秒数、脚本路径与当前状态。
     *
     * 这里只负责展示与写配置，真正的启动在宿主 `turn/end completed` 分支 —— 页面关着也生效。
     */
    function SleepSection() {
      var p = React.useState(null)
      var snap = p[0]
      var setSnap = p[1]
      var e = React.useState('')
      var err = e[0]
      var setErr = e[1]
      var d = React.useState('')
      var draftScript = d[0]
      var setDraftScript = d[1]
      var sec = React.useState('')
      var draftSeconds = sec[0]
      var setDraftSeconds = sec[1]
      var INPUT = { padding: '4px 6px', borderRadius: '6px', border: '1px solid var(--dsw-alias-border-subtle,rgba(127,127,127,.3))', background: 'transparent', color: 'inherit' }

      function load() {
        fetch(SLEEP_URL, { credentials: 'same-origin' })
          .then(function (r) { return r.ok ? r.json() : null })
          .then(function (v) {
            if (!v || !v.config) { setErr('宿主端未加载（需重启 DSH）'); return }
            setSnap(v)
            setErr('')
            setDraftScript(v.config.script)
            setDraftSeconds(String(v.config.seconds))
          })
          .catch(function () { setErr('宿主端未加载（需重启 DSH）') })
      }
      React.useEffect(function () { load() }, [])

      function post(patch) {
        fetch(SLEEP_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(patch),
        }).then(function () { load() }).catch(function () { load() })
      }

      function cancelNow() {
        fetch(SLEEP_CANCEL_URL, { method: 'POST', credentials: 'same-origin' })
          .then(function () { load() }).catch(function () { load() })
      }

      if (err) {
        return h('div', { className: 'nl-settings' },
          h('div', { className: 'nl-pSection' }, '任务完成后睡眠'),
          h('div', { className: 'nl-pGroup' },
            h(SettingRow, { title: '宿主端状态', desc: '插件主程序半侧还没加载睡眠路由（改过宿主代码后需要重启 DSH）。' },
              h('span', { style: { opacity: 0.7 } }, err))),
        )
      }

      var conf = snap && snap.config ? snap.config : null
      var script = snap && snap.script ? snap.script : null
      var running = !!(snap && snap.running)
      var lastSleep = snap ? snap.lastSleep : null
      var lastText = '还没启动过'
      if (lastSleep) {
        if (lastSleep.ok) {
          lastText = '已启动（PID ' + lastSleep.pid + '，' + lastSleep.seconds + ' 秒）'
          if (lastSleep.cancelled) lastText += '，已取消：' + lastSleep.cancelled
          else if (lastSleep.running === false) lastText += '，已结束（exit ' + lastSleep.exitCode + '）'
        } else {
          lastText = '失败：' + String(lastSleep.error || '未知错误')
        }
      }

      return h('div', { className: 'nl-settings' },
        h('div', { className: 'nl-pSection' }, '任务完成后睡眠'),
        h('div', { className: 'nl-pGroup' },
          h(SettingRow, { title: '任务完成后启动睡眠倒计时', desc: '主会话每跑完一轮，就在新控制台窗口里启动睡眠脚本：窗口内按任意键取消，你再发一条消息也会自动取消。默认开启。' },
            h(Toggle, {
              checked: !!(conf && conf.enabled),
              label: '任务完成后启动睡眠倒计时',
              title: '任务完成后启动睡眠倒计时',
              onChange: function (v) { post({ enabled: v }) },
            })),
          h(SettingRow, { title: '倒计时秒数', desc: '默认 300 秒（5 分钟），范围 30–3600。' },
            h('input', {
              type: 'number',
              min: conf ? conf.secondsMin : 30,
              max: conf ? conf.secondsMax : 3600,
              step: 30,
              'aria-label': '倒计时秒数',
              style: INPUT,
              value: draftSeconds,
              onChange: function (ev) { var v = ev.target.value; setDraftSeconds(v); var n = Math.round(Number(v)); if (isFinite(n) && n >= 30 && n <= 3600) post({ seconds: n }) },
            })),
          h(SettingRow, { title: '睡眠脚本', desc: (script ? (script.exists ? '脚本存在' : '脚本不存在，不会启动；请改路径') : '读取中…') },
            h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
              h('input', {
                type: 'text',
                'aria-label': '睡眠脚本路径',
                style: Object.assign({ width: '360px' }, INPUT),
                value: draftScript,
                onChange: function (ev) { setDraftScript(ev.target.value) },
              }),
              h('button', { type: 'button', onClick: function () { post({ script: draftScript }) } }, '保存路径'))),
        ),
        h('div', { className: 'nl-pSection' }, '当前状态'),
        h('div', { className: 'nl-pGroup' },
          h(SettingRow, { title: '倒计时', desc: '取消会结束窗口和脚本进程（taskkill /T），机器不会睡。' },
            h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
              h('span', { style: { opacity: 0.7 } }, running ? '倒计时中' : '未启动'),
              h('button', { type: 'button', disabled: !running, onClick: cancelNow }, '取消倒计时'))),
          h(SettingRow, { title: '最近一次', desc: lastSleep && lastSleep.at ? new Date(lastSleep.at).toLocaleString() : '还没启动过' },
            h('span', { style: { opacity: 0.7 } }, lastText)),
        ),
      )
    }

    // 跨模块只经 exports 引用：上次的坑就是外层直接碰 parts[0] 里的 SettingRow → ReferenceError → 空白。
    exports.AutoApproveSection = AutoApproveSection
    exports.SleepSection = SleepSection
    exports.name = PLUGIN_ID
    // cordis 服务依赖：apply() 里同步调用 ctx.slots.inject，若不声明，
    // cordis 的 ctx 代理会抛 `cannot get property "slots" without inject`，
    // 而且 apply 也不会等 slots 服务就绪。只用 slots（数据走 fetch，不用 connection）。
    exports.inject = ['slots']
    exports.apply = apply
    return module.exports
  },
})


/* ======================= mail half ======================== */
/**
 * luo-dsh002-notify-mail — 浏览器（客户端）半侧。
 *
 * 干三件事：
 *   1) 告诉宿主端「我是不是正在看着 harness 界面」：窗口有焦点且页面可见 = 在看。
 *      宿主端据此决定「看界面就不发邮件」。心跳 + 焦点/可见性变化即时上报。
 *   2) 宿主端在我在场时想提醒我（默认关闭），轮询取回来并弹提示：优先系统通知
 *      （Electron 里就是 Windows 右下角那条），弹不出来退化成界面内浮层卡片。
 *   3) 在设置面板里提供「邮件通知」一节：所有配置都在这里改，不用去命令行或手改 JSON。
 *
 * 之所以由客户端判定"在看"：只有页面自己知道窗口焦点和可见性。
 */
__register({
  id: "luo-dsh002-notify-mail",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    var React = null;
    try { React = require("react"); } catch (e) { React = null; }

    var ENDPOINT = "/luo-dsh002-notify/mail";
    var HEARTBEAT_MS = 20000;
    var POLL_MS = 4000;
    var CLIENT_ID = "c-" + Math.random().toString(36).slice(2, 10) + "-" + Date.now().toString(36);
    var lastInboxId = null;
    var pollTimer = null;
    var heartbeatTimer = null;
    var started = false;

    /* ================= 在场状态上报 ================= */

    function reportPresence() {
      var payload = {
        clientId: CLIENT_ID,
        focused: typeof document.hasFocus === "function" ? document.hasFocus() : true,
        visible: document.visibilityState !== "hidden",
      };
      try {
        fetch(ENDPOINT + "/presence", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
          keepalive: true, // 页面正在卸载时也尽量把「我走了」发出去
        }).catch(function () { /* 后端可能正在关闭，忽略 */ });
      } catch (e) { /* 忽略 */ }
      return payload;
    }

    /* ================= 界面内浮层（系统通知不可用时的退路） ================= */

    var CSS = [
      ".luo-dsh002-notify-mail-stack{position:fixed;right:18px;bottom:18px;z-index:2147483000;display:flex;flex-direction:column;gap:10px;pointer-events:none;}",
      ".luo-dsh002-notify-mail-card{pointer-events:auto;width:320px;box-sizing:border-box;padding:12px 14px;border-radius:12px;",
      "background:rgba(255,255,255,.98);color:#1b1b1f;border:1px solid rgba(0,0,0,.10);",
      "box-shadow:0 10px 30px rgba(0,0,0,.18);font:13px/1.5 system-ui,'Microsoft YaHei',sans-serif;cursor:pointer;",
      "opacity:0;transform:translateY(8px);transition:opacity .18s ease,transform .18s ease;}",
      ".luo-dsh002-notify-mail-card.is-in{opacity:1;transform:none;}",
      "body[data-ds-dark-theme] .luo-dsh002-notify-mail-card{background:rgba(32,32,36,.98);color:#ececf1;border-color:rgba(255,255,255,.14);}",
      ".luo-dsh002-notify-mail-card-title{font-weight:600;margin-bottom:2px;word-break:break-word;}",
      ".luo-dsh002-notify-mail-card-body{opacity:.78;word-break:break-word;white-space:pre-wrap;}",
      ".luo-dsh002-notify-mail-card-hint{margin-top:6px;font-size:11px;opacity:.5;}",
    ].join("");

    /**
     * 注入样式。
     *
     * 关键点：**内容变了必须替换**，不能只判断"有没有"。插件升级或客户端热重载时，
     * DOM 会按新代码重建，但上一次注入的旧 `<style>` 还留在页面里 —— 只判断存在就
     * 直接返回，新样式永远不生效，表现就是"界面文字更新了、样式却没变"。
     * （虚线分隔看不出来就是这么来的：新的 style 没被写进去。）
     */
    function ensureCss(id, text) {
      var selector = "style[data-" + id + "]";
      var existing = document.querySelector(selector);
      if (existing) {
        if (existing.textContent !== text) existing.textContent = text;
        return;
      }
      var style = document.createElement("style");
      style.setAttribute("data-" + id, "");
      style.textContent = text;
      (document.head || document.documentElement).appendChild(style);
    }

    function stack() {
      var existing = document.querySelector(".luo-dsh002-notify-mail-stack");
      if (existing) return existing;
      var node = document.createElement("div");
      node.className = "luo-dsh002-notify-mail-stack";
      (document.body || document.documentElement).appendChild(node);
      return node;
    }

    /** 点击提示时尽量跳到对应会话：找到侧栏里指向该会话的链接并点击。 */
    function openSession(sessionId) {
      try {
        if (sessionId) {
          var link = document.querySelector('a[href*="' + sessionId + '"]');
          if (link) { link.click(); return; }
        }
      } catch (e) { /* 忽略 */ }
    }

    function showCard(title, body, sessionId) {
      ensureCss("luo-dsh002-notify-mail", CSS);
      var card = document.createElement("div");
      card.className = "luo-dsh002-notify-mail-card";
      var titleNode = document.createElement("div");
      titleNode.className = "luo-dsh002-notify-mail-card-title";
      titleNode.textContent = title;
      var bodyNode = document.createElement("div");
      bodyNode.className = "luo-dsh002-notify-mail-card-body";
      bodyNode.textContent = body;
      var hint = document.createElement("div");
      hint.className = "luo-dsh002-notify-mail-card-hint";
      hint.textContent = "点击跳转 · 8 秒后自动收起";
      card.appendChild(titleNode);
      card.appendChild(bodyNode);
      card.appendChild(hint);
      card.addEventListener("click", function () { openSession(sessionId); card.remove(); });
      stack().appendChild(card);
      requestAnimationFrame(function () { card.classList.add("is-in"); });
      setTimeout(function () {
        card.classList.remove("is-in");
        setTimeout(function () { card.remove(); }, 220);
      }, 8000);
    }

    /** 优先系统通知，失败退化成浮层。 */
    function notify(item) {
      var shown = false;
      try {
        if (typeof Notification === "function") {
          if (Notification.permission === "granted") {
            var note = new Notification(item.notifyTitle || "DeepSeek Harness", {
              body: item.notifyBody || "",
              tag: "luo-dsh002-notify-mail-" + (item.sessionId || "") + "-" + item.id,
            });
            note.onclick = function () {
              try { window.focus(); } catch (e) { /* 忽略 */ }
              openSession(item.sessionId);
            };
            shown = true;
          } else if (Notification.permission === "default" && String(navigator.userAgent || "").indexOf("Electron") >= 0) {
            // Electron 里 requestPermission 不弹系统询问，直接放行。
            Notification.requestPermission().then(function (permission) {
              if (permission === "granted") notify(item);
              else showCard(item.notifyTitle, item.notifyBody, item.sessionId);
            }).catch(function () { showCard(item.notifyTitle, item.notifyBody, item.sessionId); });
            return;
          }
        }
      } catch (e) { shown = false; }
      if (!shown) showCard(item.notifyTitle || "DeepSeek Harness", item.notifyBody || "", item.sessionId);
    }

    /* ================= 轮询宿主端的提示队列 ================= */

    function pollInbox() {
      if (document.visibilityState === "hidden") return;
      var query = lastInboxId === null ? "" : "?since=" + lastInboxId;
      fetch(ENDPOINT + "/inbox" + query, { headers: { accept: "application/json" } })
        .then(function (response) { return response.ok ? response.json() : null; })
        .then(function (data) {
          if (!data) return;
          if (typeof data.next === "number") lastInboxId = data.next;
          var items = Array.isArray(data.items) ? data.items : [];
          for (var i = 0; i < items.length; i += 1) notify(items[i]);
        })
        .catch(function () { /* 后端重启中，下一轮再试 */ });
    }

    /* ================= 设置面板 ================= */

    var PANEL_CSS = [
      ".luo-dsh002-notify-mail-settings{font-size:13px;line-height:1.7;padding:4px 0 32px;max-width:820px;color:inherit;}",
      ".luo-dsh002-notify-mail-settings .status{border:1px solid rgba(127,127,127,.28);border-radius:10px;padding:10px 14px;margin-bottom:14px;background:rgba(127,127,127,.05);font-size:12px;}",
      ".luo-dsh002-notify-mail-settings .status .line{margin:2px 0;}",
      ".luo-dsh002-notify-mail-settings .ok{color:#12a150;}",
      ".luo-dsh002-notify-mail-settings .warn{color:#d97706;}",
      ".luo-dsh002-notify-mail-settings .err{color:#dc2626;}",
      ".luo-dsh002-notify-mail-settings .group{border:1px solid rgba(127,127,127,.28);border-radius:10px;padding:14px 16px;margin-bottom:14px;}",
      ".luo-dsh002-notify-mail-settings .group-title{font-weight:600;font-size:14px;margin-bottom:4px;}",
      // pre-line：说明文字里换行的地方要真的换行（授权码那两行说明就是这么写的）。
      ".luo-dsh002-notify-mail-settings .group-desc{opacity:.6;font-size:12px;margin-bottom:8px;white-space:pre-line;}",
      ".luo-dsh002-notify-mail-settings .row{display:grid;grid-template-columns:132px 1fr;align-items:center;gap:12px;margin:8px 0;}",
      ".luo-dsh002-notify-mail-settings .row>label{opacity:.85;font-size:12px;}",
      ".luo-dsh002-notify-mail-settings .field{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}",
      ".luo-dsh002-notify-mail-settings input[type='text'],.luo-dsh002-notify-mail-settings input[type='password'],.luo-dsh002-notify-mail-settings input[type='number']{padding:6px 9px;border:1px solid rgba(127,127,127,.4);border-radius:7px;background:transparent;color:inherit;font-size:13px;}",
      ".luo-dsh002-notify-mail-settings input[type='text'],.luo-dsh002-notify-mail-settings input[type='password']{width:100%;max-width:320px;}",
      ".luo-dsh002-notify-mail-settings input[type='number']{width:96px;}",
      ".luo-dsh002-notify-mail-settings .check{display:flex;align-items:center;gap:7px;font-size:13px;margin:6px 0;cursor:pointer;}",
      ".luo-dsh002-notify-mail-settings .hint{opacity:.6;font-size:12px;}",
      ".luo-dsh002-notify-mail-settings textarea{width:100%;box-sizing:border-box;min-height:126px;padding:8px 10px;border:1px solid rgba(127,127,127,.4);border-radius:7px;background:transparent;color:inherit;font-size:12.5px;line-height:1.65;font-family:ui-monospace,Consolas,'Courier New',monospace;resize:vertical;}",
      // 标题模板是单行输入框，让它占满可用宽度（默认那条 320px 对长标题不够用）。
      ".luo-dsh002-notify-mail-settings input.dsh-tpl-title{max-width:100%;font-family:ui-monospace,Consolas,'Courier New',monospace;font-size:12.5px;}",
      ".luo-dsh002-notify-mail-settings .preview{border:1px dashed rgba(127,127,127,.45);border-radius:8px;padding:10px 12px;background:rgba(127,127,127,.06);font-size:12.5px;white-space:pre-wrap;font-family:ui-monospace,Consolas,'Courier New',monospace;}",
      ".luo-dsh002-notify-mail-settings .preview .cap{opacity:.55;font-size:11px;margin:2px 0;}",
      // 分隔线用 currentColor + 半透明：深浅两个主题下都看得见（写死灰色的那条太淡了）。
      ".luo-dsh002-notify-mail-settings .divider{border-top:1px dashed currentColor;opacity:.45;margin:22px 0 14px;}",
      ".luo-dsh002-notify-mail-settings .preview-title{font-size:12px;opacity:.72;margin-bottom:8px;}",
      // 预览的切换按钮做成"分段控件"：一眼就和上面那些圆角占位符标签不是一类东西。
      ".luo-dsh002-notify-mail-settings .tabs{display:inline-flex;gap:0;margin:0 0 10px;border:1px solid rgba(127,127,127,.4);border-radius:8px;overflow:hidden;}",
      ".luo-dsh002-notify-mail-settings .tabs button{padding:4px 13px;border:0;border-radius:0;font-size:12px;}",
      ".luo-dsh002-notify-mail-settings .tabs button + button{border-left:1px solid rgba(127,127,127,.25);}",
      ".luo-dsh002-notify-mail-settings .tabs button.on{background:rgba(127,127,127,.22);font-weight:600;}",
      ".luo-dsh002-notify-mail-settings .tag{border:1px solid rgba(127,127,127,.35);border-radius:6px;padding:1px 7px;font-size:11.5px;cursor:pointer;}",
      ".luo-dsh002-notify-mail-settings .tag:hover{background:rgba(127,127,127,.14);}",
      ".luo-dsh002-notify-mail-settings .group.step{border-left:3px solid rgba(127,127,127,.5);}",
      ".luo-dsh002-notify-mail-settings .actions{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:4px 0 10px;}",
      ".luo-dsh002-notify-mail-settings button{padding:7px 14px;border:1px solid rgba(127,127,127,.45);border-radius:8px;background:transparent;color:inherit;font-size:13px;cursor:pointer;}",
      // 没有常驻的"主按钮"底色：早先给「保存设置」加过灰底，看起来像一直按着没弹起来。
      ".luo-dsh002-notify-mail-settings button:hover:not(:disabled){background:rgba(127,127,127,.14);}",
      ".luo-dsh002-notify-mail-settings button:active:not(:disabled){background:rgba(127,127,127,.22);}",
      ".luo-dsh002-notify-mail-settings button:disabled{opacity:.5;cursor:default;}",
      ".luo-dsh002-notify-mail-settings .msg{margin-top:10px;font-size:12px;white-space:pre-wrap;}",
    ].join("");

    /**
     * 会话页头那个「离开模式」按钮的样式。
     * 用 currentColor + 半透明底，深浅两个主题都跟着走（和面板同一套做法）。
     */
    var MODE_CSS = [
      ".luo-dsh002-notify-mail-mode{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border:1px solid rgba(127,127,127,.45);border-radius:999px;background:transparent;color:inherit;font:inherit;font-size:12px;line-height:1.6;cursor:pointer;white-space:nowrap;user-select:none;}",
      ".luo-dsh002-notify-mail-mode:hover:not(:disabled){background:rgba(127,127,127,.14);}",
      ".luo-dsh002-notify-mail-mode .dot{width:7px;height:7px;border-radius:50%;background:currentColor;opacity:.4;flex:none;}",
      // 开启态用蓝色：绿色是"成功/正常"，而这个状态的含义是"我不在，把消息转给我"，
      // 用绿色读起来像"一切正常"，和它的定位不搭。
      ".luo-dsh002-notify-mail-mode.on{border-color:rgba(37,99,235,.5);color:#2563eb;background:rgba(37,99,235,.12);font-weight:600;}",
      ".luo-dsh002-notify-mail-mode.on .dot{opacity:1;}",
      "body[data-ds-dark-theme] .luo-dsh002-notify-mail-mode.on{border-color:rgba(96,165,250,.55);color:#7cb0f8;background:rgba(96,165,250,.16);}",
      ".luo-dsh002-notify-mail-mode.auto{opacity:.7;cursor:default;}",
      ".luo-dsh002-notify-mail-mode.busy{opacity:.55;cursor:default;}",
    ].join("");

    /* ================= 「离开模式」按钮的状态 ================= */

    /**
     * 页头按钮与设置面板**共享**这份状态。
     *
     * 浏览器半侧是同一个模块实例，所以不需要轮询：面板里改了「自动模式」，
     * 按钮立刻跟着变；按钮切换了，面板下次读取时也是新值。
     */
    var sendState = { away: false, auto: false, loaded: false, busy: false, error: null };
    var sendListeners = [];

    function emitSendState() {
      // 复制一份再遍历：订阅者在回调里退订不会打乱这一轮。
      sendListeners.slice().forEach(function (listener) {
        try {
          listener();
        } catch (error) { /* 单个订阅者出错不该影响别的 */ }
      });
    }

    /** 把宿主端返回的配置里那两个字段接过来。 */
    function adoptSendState(config) {
      if (!config || typeof config !== "object") return;
      sendState.away = config.awayMode === true;
      sendState.auto = config.autoMode === true;
      sendState.loaded = true;
      sendState.error = null;
      emitSendState();
    }

    /** 读回当前状态（按钮第一次挂载时用）。 */
    function refreshSendState() {
      return request("/config").then(function (result) {
        if (result.ok) adoptSendState(result.data.config);
        return sendState;
      }).catch(function (error) {
        sendState.error = error.message;
        return sendState;
      });
    }

    /**
     * 点按钮：开 → 关 → 开 …（自动模式下按钮不生效）
     *
     * 只回传 `awayMode` 一个字段 —— 沿用"只写改动项"的约定，
     * 所以不会把设置面板里还没保存的改动顺手写进去。
     */
    function toggleAwayMode() {
      if (sendState.auto || sendState.busy) return;
      var next = !sendState.away;
      sendState.busy = true;
      sendState.away = next; // 先乐观更新：点下去立刻有反馈
      emitSendState();
      request("/config", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ config: { awayMode: next } }),
      }).then(function (result) {
        if (result.ok) adoptSendState(result.data.config);
        else sendState.away = !next; // 写失败就回退，别显示一个假的"开"
      }).catch(function () {
        sendState.away = !next;
      }).then(function () {
        sendState.busy = false;
        emitSendState();
      });
    }

    /** 建元素的小工具（照 dsh-custom-font 的写法，保持同一套风格）。 */
    function el(tag, props, children) {
      var node = document.createElement(tag);
      if (props) {
        Object.keys(props).forEach(function (key) {
          var value = props[key];
          if (value === undefined || value === null || value === false) return;
          if (key === "class") node.className = value;
          else if (key === "text") node.textContent = value;
          else if (key === "on") Object.keys(value).forEach(function (name) { node.addEventListener(name, value[name]); });
          else if (key === "type" || key === "value" || key === "checked" || key === "disabled"
            || key === "placeholder" || key === "min" || key === "max" || key === "step" || key === "autocomplete") node[key] = value;
          else node.setAttribute(key, value);
        });
      }
      (children || []).forEach(function (child) { if (child) node.appendChild(child); });
      return node;
    }

    function textInput(value, onChange, extra) {
      // 和 textarea 一样：on 要**合并**，否则额外加一个 focus 处理器会把 input 挤掉。
      var props = Object.assign({
        type: "text",
        value: value === undefined || value === null ? "" : String(value),
      }, extra || {});
      props.on = Object.assign(
        { input: function (event) { onChange(event.target.value); } },
        props.on || {},
      );
      return el("input", props);
    }

    function numberInput(value, onChange, extra) {
      return el("input", Object.assign({
        type: "number",
        min: 0,
        value: value === undefined || value === null ? "" : String(value),
        on: { input: function (event) { onChange(event.target.value); } },
      }, extra || {}));
    }

    function textarea(value, onChange, extra) {
      // 注意：这里的 on 要**合并**而不是被 extra 整体覆盖 —— 否则额外加一个
      // focus 处理器就会把 input 处理器挤掉，模板改了却写不进草稿。
      var props = Object.assign({
        value: value === undefined || value === null ? "" : String(value),
      }, extra || {});
      props.on = Object.assign(
        { input: function (event) { onChange(event.target.value); } },
        props.on || {},
      );
      return el("textarea", props);
    }

    /**
     * 预览用的模板渲染 —— 刻意与 lib/template.js 保持一致。
     *
     * 为什么不调宿主端接口：预览要跟着敲键立刻变，来回一趟本地 HTTP 反而卡手。
     * 这份副本只影响**预览**（真发信永远走宿主端那一份），所以即使哪天两边
     * 有了细微出入，最坏也只是预览略有不同，不会把邮件发错。
     */
    function previewRender(template, vars) {
      return String(template === undefined || template === null ? "" : template)
        .replace(/\{([^{}\r\n]*)\}/g, function (match, name) {
          var value = vars[String(name).trim()];
          return value === undefined || value === null ? "" : String(value);
        });
    }

    /** 与 lib/template.js 的 tidyText 一致：压掉连续空行、去掉首尾空行。 */
    function previewTidy(text) {
      var lines = String(text === undefined || text === null ? "" : text).replace(/\r\n?/g, "\n").split("\n");
      var out = [];
      lines.forEach(function (raw) {
        var line = raw.replace(/[ \t]+$/, "");
        if (line === "" && (out.length === 0 || out[out.length - 1] === "")) return;
        out.push(line);
      });
      while (out.length > 0 && out[out.length - 1] === "") out.pop();
      return out.join("\n");
    }

    function checkbox(label, checked, onChange, hint) {
      var box = el("input", {
        type: "checkbox",
        checked: Boolean(checked),
        on: { change: function (event) { onChange(event.target.checked); } },
      });
      var node = el("label", { class: "check" }, [box, el("span", { text: label })]);
      if (hint) node.appendChild(el("span", { class: "hint", text: hint }));
      return node;
    }

    function row(label, fieldNode, hint) {
      var field = el("div", { class: "field" }, [fieldNode]);
      if (hint) field.appendChild(el("span", { class: "hint", text: hint }));
      return el("div", { class: "row" }, [el("label", { text: label }), field]);
    }

    function request(path, options) {
      return fetch(ENDPOINT + path, options).then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (data) {
          return { ok: response.ok && data.ok !== false, status: response.status, data: data };
        });
      });
    }

    /**
     * 只挑出**真的改了**的字段。
     *
     * 为什么不在保存时把整份配置发回去：那样会把当前所有默认值也固化进用户的
     * config.json，以后再改默认值（升级插件）就不生效了。只回传差异，没碰过的项
     * 就继续跟着默认值走。
     *
     * 口令特例：读回来永远是空（不回显），所以"空"表示不修改、只有填了才回传。
     * @param {object} original - 加载/上次保存后的配置。
     * @param {object} draft - 界面上正在编辑的配置。
     * @returns {object} 只含改动的补丁对象，可能为空对象。
     */
    function diffConfig(original, draft) {
      var patch = {};
      var base = original || {};
      Object.keys(draft || {}).forEach(function (key) {
        // 只读标记 / 界面辅助字段，不属于配置本身，别回传给宿主。
        if (key === 'passSet' || key === 'passFromEnv'
          || key === 'subjectTemplateIsDefault' || key === 'bodyTemplateIsDefault') return;
        var before = base[key];
        var after = draft[key];
        if (after && typeof after === 'object' && !Array.isArray(after)) {
          var child = {};
          var childPatch = diffConfig(before && typeof before === 'object' ? before : {}, after);
          Object.keys(childPatch).forEach(function (inner) { child[inner] = childPatch[inner]; });
          if (Object.keys(child).length > 0) patch[key] = child;
          return;
        }
        if (key === 'pass') {
          if (typeof after === 'string' && after !== '') patch[key] = after;
          return;
        }
        if (JSON.stringify(before) !== JSON.stringify(after)) patch[key] = after;
      });
      return patch;
    }

    /**
     * 设置面板本体：纯 DOM 构建。
     * 不把整份配置塞进 React state——字段多、还要保留"草稿未保存"的改动，
     * 直接读草稿对象 + 手动重绘表单更简单，也和 dsh-custom-font 的做法一致。
     */
    function buildPanel(root) {
      var draft = null;    // 正在编辑的配置（未保存的改动都在这里）
      var original = null; // 加载/上次保存后的配置，用来算差异
      var level = "basic"; // "basic" = 日常项（只填两个框）；"advanced" = 高级页
      var previewKind = "turnEnd"; // 预览切换：任务完成 / 需要授权 / 等你回答
      var meta = { templates: {} }; // 宿主端下发的默认模板与占位符清单
      var templateNodes = {};      // 两个模板输入框的引用（插入占位符后要还原光标）
      var lastTemplateField = "body"; // 占位符默认插到正文模板
      var pendingFocus = null;     // 重绘后要重新聚焦的模板框
      var previewBox = null;       // 预览区容器（只重画它，避免打字时光标乱跳）
      var msgBox = el("div", { class: "msg" });
      var statusBox = el("div", { class: "status" });
      var body = el("div");
      // 保存按钮和别的按钮长一样：早先给它加了常驻的灰底（primary），看起来像"一直按着不弹起来"。
      var saveButton = el("button", { text: "保存设置", on: { click: function () { save(); } } });
      var testButton = el("button", { text: "发送测试邮件", on: { click: function () { sendTest(); } } });
      var reloadButton = el("button", { text: "重新读取", on: { click: function () { load(); } } });

      // 这行原本挂在页面最上方（"配置存在哪、授权码不回显"），对新手是天书 —— 挪进高级设置。
      root.appendChild(statusBox);
      root.appendChild(el("div", { class: "actions" }, [saveButton, testButton, reloadButton]));
      root.appendChild(msgBox);
      root.appendChild(body);

      function setMessage(kind, text) {
        if (!text) {
          msgBox.className = "msg";
          msgBox.textContent = "";
          return;
        }
        msgBox.className = "msg " + (kind === "err" ? "err" : kind === "warn" ? "warn" : "ok");
        msgBox.textContent = text;
      }

      function renderStatus() {
        while (statusBox.firstChild) statusBox.removeChild(statusBox.firstChild);
        request("/status").then(function (result) {
          var data = result.data || {};
          var readyText = data.ready ? "配置就绪" : "配置未完成（缺 " + (data.missing || []).join(", ") + "）";
          statusBox.appendChild(el("div", { class: "line " + (data.ready ? "ok" : "warn"), text: "状态：" + readyText }));
          // 这里只留"配置好没好"和"上次发信成不成"两行：判定、发信方式、配置文件路径
          // 对使用者没有意义（发信方式看页头那颗按钮就够了），要查细节用 /status 或核验脚本。
          var last = data.lastSend;
          statusBox.appendChild(el("div", {
            class: "line " + (last ? (last.ok ? "ok" : "err") : ""),
            text: "上次发信：" + (last
              ? (last.ok
                ? "成功 · " + (last.subject || "") + " · " + new Date(last.at).toLocaleString("zh-CN", { hour12: false })
                : "失败 · " + (last.error || ""))
              : "还没有发过"),
          }));
        }).catch(function () {
          statusBox.appendChild(el("div", { class: "line err", text: "读取状态失败：宿主端可能还没加载完，稍后点「重新读取」。" }));
        });
      }

      /** 建一个分组框（所有分组都长这样）。 */
      function group(title, desc, children) {
        var node = el("div", { class: "group" }, [
          el("div", { class: "group-title", text: title }),
          desc ? el("div", { class: "group-desc", text: desc }) : null,
        ]);
        (children || []).forEach(function (child) { if (child) node.appendChild(child); });
        return node;
      }

      /**
       * 表单分两级：
       *   基础页 —— 新手只要填「邮箱账号 + 授权码」，再按需改邮件模板；
       *   高级页 —— 服务器、端口、通知时机、限流等，从基础页点「高级设置」进来。
       *
       * 保存按钮不在这两层里面（它在 root 上），所以切来切去按钮始终在眼前。
       */
      function renderForm() {
        while (body.firstChild) body.removeChild(body.firstChild);
        templateNodes = {};
        if (!draft) return;
        if (level === "advanced") renderAdvanced();
        else renderBasic();
        // 点占位符会整块重绘、焦点会丢；这里补回来，方便连着插好几个。
        if (pendingFocus && templateNodes[pendingFocus]) {
          var node = templateNodes[pendingFocus];
          try {
            node.focus();
            node.setSelectionRange(node.value.length, node.value.length);
          } catch (error) { /* 光标位置不影响功能 */ }
        }
        pendingFocus = null;
      }

      /* ── 基础页 ─────────────────────────────────────────────── */

      function renderBasic() {
        var smtp = draft.smtp || {};

        body.appendChild(group(
          "邮件通道",
          "请注意：授权码为 IMAP/SMTP 授权码，不是登录密码\n"
            + "QQ 邮箱的授权码在：网页版邮箱 → 设置 → 账户与安全 → 安全设置 → POP3/IMAP/SMTP/Exchange/CardDAV 服务 → 生成授权码",
          [
            row("邮箱账号", textInput(smtp.user, function (v) { smtp.user = v.trim(); }), "你的邮箱地址"),
            row("授权码", el("input", {
              type: "password",
              autocomplete: "new-password",
              placeholder: draft.smtp.passSet ? "已设置，留空表示不修改" : (draft.smtp.passFromEnv ? "由环境变量提供" : "填授权码"),
              value: "",
              on: { input: function (event) { smtp.pass = event.target.value; } },
            })),
            row("收件地址", textInput((draft.to || []).join(", "), function (v) {
              draft.to = v.split(/[,，;\s]+/).map(function (s) { return s.trim(); }).filter(Boolean);
            }), "留空 = 发到上面的邮箱；多个用逗号分隔"),
            el("div", { class: "field" }, [
              el("span", { class: "hint", text: "服务器、端口、加密方式已按 QQ 邮箱设好，要改请进「高级设置」。" }),
            ]),
          ],
        ));

        body.appendChild(renderTemplateGroup());

        body.appendChild(group(
          "高级设置",
          "SMTP 服务器与端口、发件人显示名、通知时机、限流与启用开关。",
          [
            el("div", { class: "actions" }, [
              el("button", { text: "高级设置 ▸", on: { click: function () { level = "advanced"; renderForm(); } } }),
            ]),
          ],
        ));
      }

      /* ── 邮件内容（模板 + 预览） ────────────────────────────── */

      function renderTemplateGroup() {
        var placeholders = (meta.templates && meta.templates.placeholders) || [];

        return group(
          "邮件内容",
          "下面就是邮件正文。大括号里的词会被替换成真实内容。",
          [
            row("标题模板", templateInput("subject", draft.subjectTemplate, false)),
            row("正文模板", templateInput("body", draft.bodyTemplate, true)),
            el("div", { class: "actions" }, [
              el("button", { text: "恢复默认（精简）", on: { click: function () { useDefaultTemplates(); } } }),
              el("button", { text: "套用详细模板", on: { click: function () { useDetailedTemplate(); } } }),
            ]),
            el("div", { class: "group-desc", text: "可用占位符（点一下就插进上面最后编辑的那个框）：" }),
            el("div", { class: "field" }, placeholders.map(function (item) {
              return el("span", {
                class: "tag",
                text: "{" + item.key + "}",
                title: item.desc,
                on: { click: function () { insertPlaceholder("{" + item.key + "}"); } },
              });
            })),
            // 预览是"看效果"的地方，和上面的"改设置"用一条虚线隔开 ——
            // 否则那三颗按钮和占位符标签长得像一家人，没人看得出它们是干嘛的。
            el("div", { class: "divider" }),
            renderPreview(),
          ],
        );
      }

      /**
       * 模板输入框：记住最后编辑的是哪一个（占位符要插到那儿）。
       *
       * 标题用**单行**输入框：它天生只有一行，用多行框会白白占掉半屏高度，
       * 还会让"标题"和"正文"看起来一样重。只有正文才用多行框。
       */
      function templateInput(field, value, multiline) {
        var key = field === "subject" ? "subjectTemplate" : "bodyTemplate";
        var flag = field === "subject" ? "subjectTemplateIsDefault" : "bodyTemplateIsDefault";
        var onChange = function (next) {
          draft[key] = next;
          // 一动就不再是默认值了，保存时会真的写进配置。
          draft[flag] = false;
          renderPreviewInto();
        };
        var focus = { on: { focus: function () { lastTemplateField = field; } } };
        var node = multiline
          ? textarea(value, onChange, focus)
          : textInput(value, onChange, Object.assign({ class: "dsh-tpl-title" }, focus));
        templateNodes[field] = node;
        return node;
      }

      /** 只重画预览区（不整块重绘，免得打字时光标乱跳）。 */
      function renderPreviewInto() {
        if (!previewBox) return;
        var vars = previewVars(previewKind);
        var prefix = draft.subjectPrefix ? draft.subjectPrefix + " " : "";
        var subjectLine = prefix + String(draft.subjectTemplate || "");
        while (previewBox.firstChild) previewBox.removeChild(previewBox.firstChild);
        previewBox.appendChild(el("div", { class: "cap", text: "标题" }));
        previewBox.appendChild(el("div", { text: previewTidy(previewRender(subjectLine, vars)) || "（空）" }));
        previewBox.appendChild(el("div", { class: "cap", text: "正文" }));
        previewBox.appendChild(el("div", { text: previewTidy(previewRender(draft.bodyTemplate || "", vars)) || "（空）" }));
      }

      /** 预览区：三种通知各看一遍，编辑模板时立刻知道成品长什么样。 */
      function renderPreview() {
        var kinds = [
          { id: "turnEnd", label: "任务完成" },
          { id: "error", label: "运行出错" },
          { id: "approval", label: "需要授权" },
          { id: "question", label: "等你回答" },
          { id: "plan", label: "计划待审批" },
        ];
        var tabs = el("div", { class: "tabs" }, kinds.map(function (kind) {
          return el("button", {
            class: kind.id === previewKind ? "on" : "",
            text: kind.label,
            on: { click: function () { previewKind = kind.id; markTabs(); renderPreviewInto(); } },
          });
        }));
        // 切预览只换高亮和内容，不整块重绘 —— 免得正在编辑的光标被打断。
        function markTabs() {
          kinds.forEach(function (kind, index) {
            if (tabs.children[index]) tabs.children[index].className = kind.id === previewKind ? "on" : "";
          });
        }

        previewBox = el("div", { class: "preview" });
        var wrap = el("div", { class: "preview-block" }, [
          el("div", { class: "preview-title", text: "预览" }),
          tabs,
          previewBox,
        ]);
        renderPreviewInto();
        return wrap;
      }

      /** 预览用的样例数据（不是真数据，只为了让模板看起来具体）。 */
      function previewVars(kind) {
        var vars = {
          "会话": "继续邮件通知插件工作",
          "会话ID": "session-b4d28e9c-d696-47b0-8908-547f0180d025",
          "工作区": "F:\\Space For AI work\\harness",
          "时间": "2026-09-13 18:20:05",
          "地址": "http://127.0.0.1:3080",
          "回合": "5",
          "用时": "7 分 24 秒",
          "图标": "✅",
          "状态": "已完成",
          "工具": "",
          "摘要": "",
          "详情": "",
          "提问": "把设置面板精简一下，其他项收进高级。",
          "最后回复": "已经收进二级页面，默认正文改成三行。",
        };
        if (kind === "error") {
          vars["图标"] = "⚠️";
          vars["状态"] = "出错";
          vars["详情"] = "错误：命令执行超时（120000ms）";
        } else if (kind === "approval") {
          vars["图标"] = "🔐";
          vars["状态"] = "需要你授权";
          vars["工具"] = "pwsh";
          vars["摘要"] = "pwsh";
          vars["提问"] = "";
          vars["最后回复"] = "";
          vars["详情"] = "工具：pwsh\n原因：执行命令需要你确认\n\n任务现在停在授权这一步等你决定，回到 harness 窗口点「允许」或「拒绝」才会继续。";
        } else if (kind === "question") {
          vars["图标"] = "❓";
          vars["状态"] = "等你回答";
          vars["摘要"] = "高级设置想要哪种？";
          vars["提问"] = "";
          vars["最后回复"] = "";
          vars["详情"] = "高级设置想要哪种？\n   · 原地折叠展开\n   · 真正的二级页面\n\n任务现在停在等你回答这一步，回到 harness 窗口作答才会继续。";
        } else if (kind === "plan") {
          vars["图标"] = "📋";
          vars["状态"] = "计划待审批";
          vars["摘要"] = "通知插件补计划审批";
          vars["提问"] = "";
          vars["最后回复"] = "";
          vars["详情"] = "# 通知插件补计划审批\n\n1. 宿主端监听 tool/ptc-dispatch-start\n2. 新增 plan 音色与邮件色调\n3. 界面加一行开关\n\n任务停在计划审批这一步，回到 harness 窗口点「批准」或「继续规划」才会往下走。";
        }
        return vars;
      }

      function insertPlaceholder(text) {
        var field = lastTemplateField;
        var key = field === "subject" ? "subjectTemplate" : "bodyTemplate";
        var current = String(draft[key] || "");
        var glue = current === "" || /\s$/.test(current) ? "" : field === "subject" ? " " : "\n";
        draft[key] = current + glue + text;
        draft[field === "subject" ? "subjectTemplateIsDefault" : "bodyTemplateIsDefault"] = false;
        pendingFocus = field;
        renderForm();
      }

      /** 「恢复默认」= 清空自定义，继续跟随插件升级后的内置模板。 */
      function useDefaultTemplates() {
        var templates = meta.templates || {};
        draft.subjectTemplate = templates.defaultSubject || "";
        draft.bodyTemplate = templates.defaultBody || "";
        draft.subjectTemplateIsDefault = true;
        draft.bodyTemplateIsDefault = true;
        renderForm();
      }

      function useDetailedTemplate() {
        var templates = meta.templates || {};
        draft.bodyTemplate = templates.detailedBody || draft.bodyTemplate;
        draft.bodyTemplateIsDefault = false;
        renderForm();
      }

      /* ── 高级页 ─────────────────────────────────────────────── */

      function renderAdvanced() {
        var smtp = draft.smtp || {};
        var events = draft.events || {};

        body.appendChild(group(
          "高级设置",
          // 从页面最上方挪过来的：这些是"配置存在哪、口令怎么处理"的说明，
          // 日常使用不需要看到。
          "这些设置保存在宿主端的 config.json 里，改完点上面的「保存设置」立即生效，不用重启 DSH。\n"
            + "授权码只存在本机，读回界面时永远为空（留空 = 不修改）。",
          [
            el("div", { class: "actions" }, [
              el("button", { text: "← 返回基础设置", on: { click: function () { level = "basic"; renderForm(); } } }),
            ]),
          ],
        ));

        body.appendChild(group(
          "发信时机",
          "默认由会话页头右上角的「离开模式」按钮说了算：开着 → 有通知就发邮件；关着 → 一封都不发。",
          [
            checkbox("自动模式：不看按钮，按「是否在看界面」自动发（旧行为）", draft.autoMode, function (v) {
              draft.autoMode = v;
              // 顺手让页头按钮立刻变灰/恢复，不用等保存
              adoptSendState({ awayMode: draft.awayMode, autoMode: v });
            }),
            el("div", { class: "field" }, [
              el("span", { class: "hint", text: "自动判断只看窗口有没有焦点：「人走了但窗口还开着」会被当成你还在看。" }),
            ]),
          ],
        ));

        body.appendChild(group(
          "SMTP 服务器",
          "默认已适配 QQ 邮箱（smtp.qq.com:465，隐式 TLS）。换别的邮箱服务商时才需要动。",
          [
            row("服务器", textInput(smtp.host, function (v) { smtp.host = v.trim(); })),
            row("端口", numberInput(smtp.port, function (v) { smtp.port = Number(v) || 465; }), "465 = 隐式 TLS"),
            row("账号", textInput(smtp.user, function (v) { smtp.user = v.trim(); }), "通常就是你的邮箱地址"),
            row("授权码", el("input", {
              type: "password",
              autocomplete: "new-password",
              placeholder: draft.smtp.passSet ? "已设置，留空表示不修改" : (draft.smtp.passFromEnv ? "由环境变量提供" : "填授权码"),
              value: "",
              on: { input: function (event) { smtp.pass = event.target.value; } },
            })),
            row("发件人", textInput(smtp.from, function (v) { smtp.from = v.trim(); }), "留空 = 用账号"),
            row("发件显示名", textInput(smtp.fromName, function (v) { smtp.fromName = v.trim(); })),
            row("收件地址", textInput((draft.to || []).join(", "), function (v) {
              draft.to = v.split(/[,，;\s]+/).map(function (s) { return s.trim(); }).filter(Boolean);
            }), "多个用逗号分隔；留空 = 发给自己"),
            el("div", { class: "row" }, [el("label", { text: "加密" }), el("div", { class: "field" }, [
              checkbox("使用 TLS（465 端口勾选；587 不勾，走 STARTTLS）", smtp.secure, function (v) { smtp.secure = v; }),
              checkbox("校验证书", smtp.rejectUnauthorized !== false, function (v) { smtp.rejectUnauthorized = v; }),
              checkbox("允许无 TLS 明文发送（仅本机/内网中继）", smtp.allowInsecure === true, function (v) { smtp.allowInsecure = v; }),
            ])]),
          ],
        ));

        /* ── 通知时机 ── */
        body.appendChild(el("div", { class: "group" }, [
          el("div", { class: "group-title", text: "通知时机" }),
          el("div", { class: "group-desc", text: "勾选的类型才会通知；具体发不发邮件由页头「离开模式」开关决定。" }),
          checkbox("任务完成时通知", events.turnEnd, function (v) { events.turnEnd = v; }),
          checkbox("运行出错时通知", events.error !== false, function (v) { events.error = v; }, "与「任务完成」分开：只想收出错邮件时，把上一项取消即可"),
          checkbox("工具需要我授权时通知", events.approval, function (v) { events.approval = v; }),
          checkbox("助手向我提问、等我回答时通知", events.question, function (v) { events.question = v; }),
          checkbox("计划写好、等你审批时通知", events.planApproval !== false, function (v) { events.planApproval = v; }),
          checkbox("子会话（subagent / 工作流子任务）也通知", draft.includeSubagents, function (v) { draft.includeSubagents = v; }, "默认只报主对话，避免一次任务收到一串邮件"),
          el("div", { class: "group-desc", text: "下面三项是「看界面时也弹一条提示」，默认全关——桌面外壳自己会弹完成通知，避免重复。" }),
          checkbox("看界面时也弹「任务完成」提示", draft.notifyWhenFocused, function (v) { draft.notifyWhenFocused = v; }),
          checkbox("看界面时也弹「需要授权」提示", draft.approvalNotifyWhenFocused, function (v) { draft.approvalNotifyWhenFocused = v; }),
          checkbox("看界面时也弹「向我提问」提示", draft.questionNotifyWhenFocused, function (v) { draft.questionNotifyWhenFocused = v; }),
        ]));

        body.appendChild(group(
          "标题与地址",
          "标题前缀会加在每封邮件标题最前面；「摘要长度」只影响 {提问} 与 {最后回复} 这两个占位符的截断长度。",
          [
            row("标题前缀", textInput(draft.subjectPrefix, function (v) { draft.subjectPrefix = v.trim(); }), "例如 [DSH]"),
            row("正文里的地址", textInput(draft.linkBase, function (v) { draft.linkBase = v.trim(); }), "留空 = 自动使用当前端口（重启换端口也不会失效）"),
            row("摘要长度", numberInput(draft.excerptChars, function (v) { draft.excerptChars = Number(v) || 0; }), "字符"),
          ],
        ));

        /* ── 限流与判定 ── */
        body.appendChild(el("div", { class: "group" }, [
          el("div", { class: "group-title", text: "限流与判定" }),
          row("同类通知最小间隔", numberInput(draft.minIntervalSeconds, function (v) { draft.minIntervalSeconds = Number(v) || 0; }), "秒（同一会话）"),
          row("每分钟最多发", numberInput(draft.maxPerMinute, function (v) { draft.maxPerMinute = Number(v) || 0; }), "封，防死循环刷屏"),
          row("心跳过期判定", numberInput(draft.watchingStaleSeconds, function (v) { draft.watchingStaleSeconds = Number(v) || 0; }), "秒收不到界面心跳就当你已离开"),
          checkbox("启用插件（关掉后只保留设置，不发任何通知）", draft.enabled, function (v) { draft.enabled = v; }),
        ]));
      }

      /**
       * 把宿主端返回的配置接过来当草稿。
       *
       * 模板留空 = 用内置默认。界面上不能显示成空白（用户会以为坏了），所以填上
       * 默认文本，同时记一个"还是默认"的标记 —— 保存时按标记发回空串，于是没
       * 自定义过的用户能继续跟随插件升级后的默认模板。
       */
      function adopt(config) {
        original = config;
        draft = JSON.parse(JSON.stringify(config));
        // 面板读到的配置也顺手同步给页头那个按钮，两边永远一致。
        adoptSendState(config);
        var templates = meta.templates || {};
        draft.subjectTemplateIsDefault = !String(draft.subjectTemplate || "").trim();
        draft.bodyTemplateIsDefault = !String(draft.bodyTemplate || "").trim();
        if (draft.subjectTemplateIsDefault) draft.subjectTemplate = templates.defaultSubject || "";
        if (draft.bodyTemplateIsDefault) draft.bodyTemplate = templates.defaultBody || "";
      }

      function load() {
        setMessage(null, "");
        request("/config").then(function (result) {
          if (!result.ok) {
            setMessage("err", "读取配置失败：" + JSON.stringify(result.data));
            return;
          }
          if (result.data.templates) meta = { templates: result.data.templates };
          adopt(result.data.config);
          renderForm();
          renderStatus();
        }).catch(function (error) {
          setMessage("err", "读取配置失败：" + error.message + "\n（若刚装好插件，确认已经重启过 DSH）");
        });
      }

      function save() {
        if (!draft) return;
        var patch = diffConfig(original, draft);
        // diffConfig 会把"界面里预填的默认模板"当成改动（草稿里是默认文本，配置里是空串）。
        // 这里按标记纠正：没自定义过就不回传，免得把默认模板固化进用户的配置文件，
        // 以后插件改进了默认模板他却收不到。
        delete patch.subjectTemplate;
        delete patch.bodyTemplate;
        // 模板：仍是默认的（或刚点了「恢复默认」）就发空串 = 继续跟随内置默认。
        var subjectOut = draft.subjectTemplateIsDefault ? "" : String(draft.subjectTemplate || "");
        var bodyOut = draft.bodyTemplateIsDefault ? "" : String(draft.bodyTemplate || "");
        var subjectChanged = subjectOut !== String(original.subjectTemplate || "");
        var bodyChanged = bodyOut !== String(original.bodyTemplate || "");
        if (Object.keys(patch).length === 0 && !subjectChanged && !bodyChanged) {
          setMessage("warn", "没有检测到改动。");
          return;
        }
        // 只回传真的改了的那一项 —— 没动过的模板不该被平白写进用户的配置文件。
        if (subjectChanged) patch.subjectTemplate = subjectOut;
        if (bodyChanged) patch.bodyTemplate = bodyOut;
        saveButton.disabled = true;
        setMessage(null, "");
        request("/config", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ config: patch }),
        }).then(function (result) {
          if (!result.ok) {
            setMessage("err", "保存失败：" + (result.data.error || JSON.stringify(result.data)));
            return;
          }
          if (result.data.templates) meta = { templates: result.data.templates };
          adopt(result.data.config);
          renderForm();
          renderStatus();
          var warnings = result.data.warnings || [];
          var base = result.data.ready
            ? "已保存（只写入了改动项），配置就绪。"
            : "已保存，但还缺：" + (result.data.missing || []).join(", ");
          setMessage(warnings.length ? "warn" : (result.data.ready ? "ok" : "warn"),
            warnings.length ? base + "\n" + warnings.join("\n") : base);
        }).catch(function (error) {
          setMessage("err", "保存失败：" + error.message);
        }).then(function () {
          saveButton.disabled = false;
        });
      }

      function sendTest() {
        testButton.disabled = true;
        setMessage(null, "正在发送测试邮件……");
        request("/test", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ config: draft }),
        }).then(function (result) {
          if (result.ok) setMessage("ok", "测试邮件已投递 → " + (result.data.to || []).join(", ") + "\n（用的就是上面这些值，还没保存也没关系）");
          else setMessage("err", "发送失败：" + (result.data.error || JSON.stringify(result.data)));
          renderStatus();
        }).catch(function (error) {
          setMessage("err", "发送失败：" + error.message);
        }).then(function () {
          testButton.disabled = false;
        });
      }

      load();
    }

    function EmailNotifySettings() {
      var ref = React.useRef(null);
      React.useEffect(function () {
        if (!ref.current) return;
        // 每次打开设置页都重建，保证显示的是最新配置。
        ref.current.innerHTML = "";
        ensureCss("luo-dsh002-notify-mail-panel", PANEL_CSS);
        var panel = el("div", { class: "luo-dsh002-notify-mail-settings" });
        ref.current.appendChild(panel);
        buildPanel(panel);
      }, []);
      return React.createElement("div", { ref: ref });
    }

    /**
     * 会话页头最右侧的「离开模式」开关。
     *
     * 为什么要这么个按钮：靠"窗口有没有焦点"猜你在不在电脑前并不可靠 ——
     * 人走了、窗口还开着（甚至还是焦点）是最常见的情况，那时自动判定会以为
     * 你还在看，于是你在外面一封都收不到。所以把决定权交回给人：
     * 点一下 = 我要离开，有通知就发邮件；再点一下 = 我在这儿，别发。
     *
     * 挂的是 `conversation.session.header.utilities`：官方文档说这一列就是给
     * "可选会话工具"用的（渲染在页头最右侧，不会挤动原有的会话操作）。
     */
    function SendModeButton() {
      var ref = React.useRef(null);

      React.useEffect(function () {
        var draw = function () {
          var host = ref.current;
          if (!host) return;
          ensureCss("luo-dsh002-notify-mail-mode", MODE_CSS);
          while (host.firstChild) host.removeChild(host.firstChild);

          var className = "luo-dsh002-notify-mail-mode";
          var label;
          var hint;
          if (sendState.auto) {
            className += " auto";
            label = "离开模式：自动";
            hint = "自动模式已开启（在「设置 → 邮件通知 → 高级设置」里关掉它，这个按钮才管用）";
          } else if (sendState.away) {
            className += " on";
            label = "离开模式：开";
            hint = "现在所有勾选的通知都会发邮件（不管你在不在看界面）。再点一下关闭。";
          } else {
            label = "离开模式：关";
            hint = "现在不会发任何邮件。点一下开启：有通知就发到你邮箱。";
          }
          if (sendState.busy) className += " busy";
          if (sendState.error) hint += "（读配置失败：" + sendState.error + "）";

          host.appendChild(el("button", {
            class: className,
            type: "button",
            title: hint,
            disabled: sendState.auto || sendState.busy,
            on: { click: toggleAwayMode },
          }, [
            el("span", { class: "dot" }),
            el("span", { text: label }),
          ]));
        };

        sendListeners.push(draw);
        draw();
        if (!sendState.loaded) refreshSendState();
        return function () {
          var index = sendListeners.indexOf(draw);
          if (index >= 0) sendListeners.splice(index, 1);
        };
      }, []);

      return React.createElement("div", { ref: ref });
    }

    /* ================= 启动 ================= */

    function start() {
      if (started) return;
      started = true;
      reportPresence();

      // 焦点 / 可见性变化必须立刻上报：宿主端靠它判断"我是不是在看界面"。
      // 刻意不监听鼠标键盘活动——20 秒心跳已足够保持"在场"的新鲜度，
      // 每次敲键都发一个请求只会白白刷本地接口。
      window.addEventListener("focus", reportPresence);
      window.addEventListener("blur", reportPresence);
      document.addEventListener("visibilitychange", reportPresence);
      window.addEventListener("pagehide", reportPresence);
      window.addEventListener("beforeunload", reportPresence);

      heartbeatTimer = setInterval(reportPresence, HEARTBEAT_MS);
      pollTimer = setInterval(pollInbox, POLL_MS);
      setTimeout(pollInbox, 1500);
    }

    function stop() {
      started = false;
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (pollTimer) clearInterval(pollTimer);
      heartbeatTimer = null;
      pollTimer = null;
    }

    function apply(ctx) {
      start();

      // 不依赖宿主服务：设置面板走插件自己的 HTTP 接口读写配置。
      var slots = ctx && ctx.slots ? ctx.slots : (ctx && typeof ctx.get === "function" ? ctx.get("slots") : null);
      if (!React || !slots || typeof slots.inject !== "function" || typeof slots.register !== "function") return;

      // 一个槽位注册失败不该拖垮另一个（比如某个 DSH 版本没有页头那一列）。
      var injectSafely = function (name, produce) {
        try {
          slots.inject(name, produce);
        } catch (error) { /* 该槽位在这个版本里不存在就算了 */ }
      };

      // 会话页头最右侧的「离开模式」开关（官方文档：这一列就是给可选会话工具用的）。
      injectSafely("conversation.session.header.utilities", function () {
        return slots.register({
          name: "conversation.session.header.utilities",
          id: "luo-dsh002-notify-mail-away",
          order: 60,
        }, function () { return React.createElement(SendModeButton); });
      });
    }

    // 模块一被求值就开始上报：在场信息要尽早送到宿主端。
    if (typeof document !== "undefined") start();

    // 声明依赖 slots：这样加载器会等 slots 服务就绪后再调用 apply，
    // 设置面板才不会被"服务还没到"这一个理由悄悄跳过（与 dsh-custom-font 一致）。
    exports.SettingsPage = EmailNotifySettings;
    exports.apply = apply;
    exports.inject = ["slots"];
    exports.name = "luo-dsh002-notify-mail";
    exports.stop = stop;
    return module.exports;
  }
});


/* ======================= merged exports =================== */
    var React = require('react')
    var h = React.createElement
    var soundMod = parts[0]
    var mailMod = parts[1]

    var TAB_STYLE = { display: 'flex', gap: '2px', marginBottom: '10px', borderBottom: '1px solid rgba(127,127,127,.25)' }
    var TAB_BASE = { border: 'none', background: 'none', cursor: 'pointer', padding: '6px 14px', fontSize: '13px', color: 'inherit', opacity: 0.6, borderBottom: '2px solid transparent', marginBottom: '-1px' }
    var TAB_ON = { opacity: 1, borderBottom: '2px solid currentColor', fontWeight: 600 }

    function tabButton(id, label, current, onPick) {
      return h('button', {
        key: id,
        type: 'button',
        role: 'tab',
        'aria-selected': current === id,
        style: current === id ? Object.assign({}, TAB_BASE, TAB_ON) : TAB_BASE,
        onClick: function () { onPick(id) },
      }, label)
    }

    var WHALE_URL = '/luo-dsh002-notify/sound/whale'

    /** 自动审批：这里只做说明与状态，开关在输入框那个闪电按钮上。 */
    function AutoApprovePane() {
      return h('div', { className: 'nl-settings' },
        h('div', { className: 'nl-pSection' }, '计划自动审批'),
        h('div', { className: 'nl-pGroup' },
          h(SettingRow, { title: '开关在哪', desc: '输入框里、计划模式图标右边的闪电按钮。按会话生效。' },
            h('span', { style: { opacity: 0.7 } }, '闪电按钮')),
          h(SettingRow, { title: '一次任务后自动关闭', desc: '任务一结束（turn/end）就自动关掉，下个任务仍然会问你。' },
            h('span', { style: { opacity: 0.7 } }, '始终启用')),
          h(SettingRow, { title: '开着时邮件发什么', desc: '不再发「计划待审批，等你点头」，改发「计划已自动批准」，正文是完整计划原文，不截断。' },
            h('span', { style: { opacity: 0.7 } }, '完整计划')),
          h(SettingRow, { title: '没开时', desc: '保持原样：计划待审批会给你发提醒邮件。' },
            h('span', { style: { opacity: 0.7 } }, '照常提醒')),
        ),
        h('div', { className: 'nl-pSection' }, '关于'),
        h('div', { className: 'nl-pGroup' },
          h(SettingRow, { title: '版权', desc: '本地定制插件。' },
            h('span', { style: { opacity: 0.7 } }, '© luosedebai')),
        ),
      )
    }

    /** 小鲸鱼联动：显示每个事件现在由谁响。 */
    function WhalePane() {
      var pair = React.useState(null)
      var data = pair[0]
      var setData = pair[1]
      var errPair = React.useState('')
      var err = errPair[0]
      var setErr = errPair[1]
      React.useEffect(function () {
        fetch(WHALE_URL, { credentials: 'same-origin' })
          .then(function (r) { return r.json() })
          .then(function (d) { setData(d) })
          .catch(function (e) { setErr(String(e && e.message)) })
      }, [])
      var names = { done: '任务完成', question: '需要你回答', approval: '需要你授权', error: '运行出错', plan: '计划待审批' }
      var rows = []
      if (data) {
        Object.keys(names).forEach(function (k) {
          var byWhale = data.events && data.events[k] === true
          var who = data.mode !== 'smart' ? '本插件' : (byWhale ? '小鲸鱼' : '本插件')
          if (data.mode === 'off') who = '都不响'
          rows.push(h(SettingRow, { key: k, title: names[k], desc: '当前由：' + who },
            h('span', { style: { opacity: 0.7 } }, who)))
        })
      }
      return h('div', { className: 'nl-settings' },
        h('div', { className: 'nl-pSection' }, '小鲸鱼联动'),
        h('div', { className: 'nl-pGroup' },
          h(SettingRow, { title: '检测状态', desc: data ? (data.installed ? '已检测到小鲸鱼挂件' : '未检测到小鲸鱼挂件') : (err ? '读取失败：' + err : '读取中…') },
            h('span', { style: { opacity: 0.7 } }, data ? (data.installed ? '已检测到' : '未检测到') : '—')),
          h(SettingRow, { title: '当前模式', desc: '智能判断时，小鲸鱼已经负责的事件本插件不重复提醒。' },
            h('span', { style: { opacity: 0.7 } }, data ? String(data.mode) : '—')),
        ),
        h('div', { className: 'nl-pSection' }, '逐事件归属'),
        h('div', { className: 'nl-pGroup' }, rows.length ? rows : '读取中…'),
      )
    }

    /** 002 自己的设置页：提示音 / 邮件通知 / 计划自动审批 三个页签共用一个入口。 */
    function UnifiedSettings() {
      var pair = React.useState('sound')
      var tab = pair[0]
      var setTab = pair[1]
      var body = null
      if (tab === 'sound' && soundMod && soundMod.SettingsPage) body = h(soundMod.SettingsPage)
      else if (tab === 'mail' && mailMod && mailMod.SettingsPage) body = h(mailMod.SettingsPage)
      else if (tab === 'auto' && soundMod && soundMod.AutoApproveSection) body = h(soundMod.AutoApproveSection)
      else if (tab === 'sleep' && soundMod && soundMod.SleepSection) body = h(soundMod.SleepSection)

      return h('div', { className: 'nl-settings' },
        h('div', { style: TAB_STYLE, role: 'tablist' },
          tabButton('sound', '提示音', tab, setTab),
          tabButton('mail', '邮件通知', tab, setTab),
          tabButton('auto', '计划自动审批', tab, setTab),
          tabButton('sleep', '完成与睡眠', tab, setTab),
        ),
        body,
      )
    }

    var merged = { exports: {} }
    var exports = merged.exports
    exports.name = 'luo-dsh002-notify'
    exports.inject = ['slots']

    exports.apply = function (ctx) {
      var disposers = []
      for (var i = 0; i < parts.length; i++) {
        var part = parts[i]
        if (!part || typeof part.apply !== 'function') continue
        try {
          var off = part.apply(ctx)
          if (typeof off === 'function') disposers.push(off)
        } catch (err) {
          try { console.warn('[luo-dsh002-notify] half failed to apply:', err) } catch (e) {}
        }
      }
      // 唯一的设置入口：两个半侧各自都不再注册设置页。
      try {
        ctx.slots.inject('settings.section', function () {
          return ctx.slots.register({
            name: 'settings.section',
            id: 'luo-dsh002-notify',
            order: 65,
            label: function () { return 'luo-dsh002-notify' },
          }, UnifiedSettings)
        })
      } catch (err) {
        try { console.warn('[luo-dsh002-notify] settings section failed:', err) } catch (e) {}
      }
      return function () {
        for (var i = 0; i < disposers.length; i++) { try { disposers[i]() } catch (err) {} }
        for (var j = 0; j < parts.length; j++) {
          var part = parts[j]
          if (part && typeof part.stop === 'function') { try { part.stop() } catch (err) {} }
        }
      }
    }

    return merged.exports
  },
})
