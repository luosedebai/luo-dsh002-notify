/**
 * luo-dsh002-notify — 本地合并版通知插件。
 *
 * 把两个功能重叠的第三方通知插件并成一个本地插件：
 *   · 提示音半侧（原 dsh-notify-sound-plus）：任务完成 / 需要回答 / 需要授权 / 出错时
 *     用 Web Audio 合成提示音，可逐事件选音、上传自定义音频、临时静音。
 *   · 邮件半侧（原 dsh-email-notify）：离开模式开着时，用邮件把同一批事件发到手机上。
 *
 * 两半各自保留原来的实现（lib/sound.js、lib/email.js），本文件只做装配：同一个 ctx 上
 * 先后 apply，谁失败都不影响另一半。
 *
 * 和原始版本的实质差异只有一处，但很重要：**所有 HTTP 路由都过一道同源闸**。
 * 原始插件把路由直接挂到 webServer 上，而 DSH 的核心路由是要登录的（401）；
 * 结果是任何本地进程、乃至用户浏览器里随便一个网页，都能 POST 它们的配置接口
 * （text/plain 也算 CORS 简单请求，不需要预检），改收件人、改 SMTP 服务器。
 * 这里在注册处统一包一层：只接受同源/回环请求，跨源一律 403。
 *
 * @module luo-dsh002-notify
 */
import sound from './lib/sound.js'
import * as mail from './lib/email.js'

export const name = 'luo-dsh002-notify'

/** 两半各自在内部 inject(['webServer'])，这里不提前声明。 */
export const inject = []

/** 允许的 Host：本机回环。DSH 的 web 服务就监听在这里。 */
const LOOPBACK_HOST = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i

/**
 * 请求是否来自本页面自身。
 *
 * 判据是「浏览器是不是被别的站点指使着发的这个请求」：
 *   · 带 Origin 且不是回环 → 跨源，拒。
 *   · Sec-Fetch-Site 为 cross-site / same-site → 跨源，拒。
 * 没有 Origin 的请求（curl、本地脚本、同源 GET）放行 —— 能发这种请求的本地进程
 * 本来就有读整个用户目录的权限，挡它没有意义。
 *
 * @param {import('node:http').IncomingMessage} request
 * @returns {boolean}
 */
function isSameOrigin(request) {
  const origin = request.headers.origin
  if (typeof origin === 'string' && origin && origin !== 'null') {
    try {
      const host = new URL(origin).host
      if (!LOOPBACK_HOST.test(host)) return false
    } catch {
      return false
    }
  } else if (origin === 'null') {
    // file:// 或 sandbox iframe 发起的请求：不是我们的页面。
    return false
  }
  const site = request.headers['sec-fetch-site']
  if (typeof site === 'string' && (site === 'cross-site' || site === 'same-site')) return false
  return true
}

/**
 * 把一条路由的 handler 包成「先过同源闸」。
 *
 * @param {{path: string, handler: Function}} route
 * @returns {{path: string, handler: Function}}
 */
function guardRoute(route) {
  const handler = route.handler
  if (typeof handler !== 'function') return route
  return {
    ...route,
    handler(request, response, ...rest) {
      if (!isSameOrigin(request)) {
        try {
          response.writeHead(403, { 'content-type': 'application/json; charset=utf-8' })
          response.end(JSON.stringify({ error: 'cross-origin request refused' }))
        } catch { /* 连接已断 */ }
        return undefined
      }
      return handler(request, response, ...rest)
    },
  }
}

/**
 * 给一半插件的 ctx 装一层 webServer 代理：register 出来的路由全部过同源闸。
 *
 * 两半都在自己的 apply 里 ctx.inject(['webServer'], …)，所以拦 inject 就够，
 * 不必改它们的源码。
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @returns {import('@deepseek-ai/cordis').Context}
 */
function withGuardedRoutes(ctx) {
  return new Proxy(ctx, {
    get(target, property, receiver) {
      if (property !== 'inject') return Reflect.get(target, property, receiver)
      return (services, callback) => target.inject(services, (inner) => {
        const server = inner && inner.webServer
        if (!server || typeof server.register !== 'function') return callback(inner)
        const guarded = new Proxy(server, {
          get(serverTarget, serverProperty, serverReceiver) {
            if (serverProperty !== 'register') return Reflect.get(serverTarget, serverProperty, serverReceiver)
            return (route) => serverTarget.register(guardRoute(route))
          },
        })
        return callback(new Proxy(inner, {
          get(innerTarget, innerProperty, innerReceiver) {
            if (innerProperty === 'webServer') return guarded
            return Reflect.get(innerTarget, innerProperty, innerReceiver)
          },
        }))
      })
    },
  })
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {object} [config]
 */
export function apply(ctx, config) {
  const guarded = withGuardedRoutes(ctx)
  const halves = [
    ['sound', sound],
    ['mail', mail],
  ]

  for (const [label, half] of halves) {
    if (!half || typeof half.apply !== 'function') continue
    try {
      half.apply(guarded, config)
    } catch (error) {
      // 一半挂掉不能让另一半也跟着哑掉：两个通道本来就是独立的。
      try {
        const logger = ctx.logger
        if (logger && typeof logger.warn === 'function') {
          logger.warn('[luo-dsh002-notify] ' + label + ' 半侧启动失败：' + String((error && error.message) || error))
        }
      } catch { /* 日志不可用就算了 */ }
    }
  }
}

export default { name, inject, apply }
