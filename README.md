# luo-dsh002-notify

> 版权：luosedebai · 本地定制插件。

DSH 的通知与自动化一体化插件：提示音、系统通知、邮件通知、计划模式自动批准、出错自动续跑，以及任务完成后的倒计时睡眠。设置页里只有「通知」一个入口，里面分「提示音 / 邮件」两栏。

## 功能

- **提示音**：可换音频文件、按会话静音，音量与音源都走设置页。
- **系统通知**：任务完成、出错时弹 Windows 通知。
- **邮件通知**：SMTP 发信，支持隐式 TLS / STARTTLS，账号密码存在本地配置文件里；未配置时不发信。
- **计划自动批准**：模型调用 `exit_plan_mode` 征求意见时直接返回「批准」，评审卡不弹出。
- **出错自动续跑**：出错后自动回一句「检测到错误，请继续任务。」。
- **倒计时睡眠**：任务完成后在新窗口里跑倒计时脚本，按任意键取消，到点挂起本机（脚本见 `assets/sleep-countdown.ps1`，路径可在设置页改）。

## 安装

1. 把本目录放到 `~/.dsh/local-plugins/luo-dsh002-notify/`。
2. 在 `~/.dsh/profiles/desktop/package.json` 的 `dependencies` 里加一行：

   ```json
   "luo-dsh002-notify": "file:../../local-plugins/luo-dsh002-notify"
   ```

3. 把整个目录复制到 `~/.dsh/profiles/desktop/node_modules/luo-dsh002-notify/`。
4. 重启 DSH，设置页里出现「通知」入口。

## 配置存储

全部在 `~/.dsh/luo-dsh002-notify/` 下，升级插件不会覆盖：

| 文件 | 内容 |
| --- | --- |
| `mail.json` | SMTP 主机、端口、账号、授权码、发件人 |
| `sound.json` | 提示音开关、音量、自定义音频 |
| `sound-audio/` | 用户导入的音频文件 |
| `sleep.json` | 倒计时开关、秒数、脚本路径 |
| `auto-approve.json` | 自动批准开关 |

授权码也可以用环境变量 `DSH_EMAIL_NOTIFY_PASS` 提供，避免落盘。

## 构建

`client.js` 是构建产物，由 `build.mjs` 从 `lib/*.src.js` 拼出来（会做锚点切片、去重、注册表合并）。**不要直接手改 `client.js`**，改 `lib/` 里的源，然后：

```bash
node build.mjs
```

`build.mjs` 只依赖 Node 内置模块，不需要安装任何依赖。

## HTTP 路由

宿主侧路由都在 `/luo-dsh002-notify/` 下，每个 handler 外面包了一层同源闸：`Origin` 不是 loopback、或 `Sec-Fetch-Site` 是 `cross-site` / `same-site` 时直接 403。没有 `Origin` 的本地请求（curl、脚本）照常放行。

## 与计划模式插件的关系

小闪电就是给计划模式配的开关。计划评审卡由计划模式插件产出：模型调用 `exit_plan_mode` 征求意见，请求带 `intent.kind === 'plan-review'`。计划模式入口一般在输入框左侧（`dsh-flash-presets` 的「计划模式」按钮是 order 5，小闪电紧跟其后 order 6）。

本插件挂 `user-questions/request` 瀑布，命中这种请求且本会话开关为 `once` / `always` 时直接回「批准」，评审卡不弹。

- 不依赖任何计划模式插件：只认这条瀑布；宿主没有计划模式时它也不会触发。
- `dsh-flash-presets` 从 0.3.4 起自己也带一个自动批准开关（它计划面板里的环形图标），走同一条瀑布。两个都开时结果一样，都是批准，只是先跑到的那个作答。
- 想让小闪电成为唯一开关，就把对方的自动批准关掉；只关小闪电、开着对方的，计划照样自动批准。

## 限制

- 仅 Windows：通知、托盘、睡眠脚本都按 Windows 写的。
- 邮件功能需要自己的 SMTP 账号，插件不内置任何邮箱。
- 自动批准与自动续跑会替你发消息，介意就先在设置页关掉。
- 自动批准只对非子代理会话生效；与另一个同样自动批准计划评审的插件同时开着时，最终由谁作答取决于加载顺序，但结果都是批准。

## 关于 Star

这个插件最初只是给自己的 DSH 加个小功能，后来一直在用、也一直在改。如果它替你省了几分钟，去仓库右上角点个 Star，我大概会因为多一个人在用而继续修它。
## 许可

MIT。随便改、随便发，保留版权声明即可。