// 前端埋点（2026-10-21）：只做「行为漏斗」，不传命理内容、不传邮箱等个人信息。
// 设计取舍：
//   · 零第三方 SDK、零 cookie —— sid 存 localStorage，首次触达的 UTM 存 sessionStorage；
//   · 用 navigator.sendBeacon 发送，页面跳转/关闭时不丢事件（pay_click 恰好发生在跳转前）；
//   · 任何失败都静默——埋点绝不能影响排盘与支付主流程。
// ★ 本文件禁止在模块顶层访问 window（site-audit 断言：客户端页顶层不得用 window）。

import type { conversionEvents } from './conversionEvents'
import type { TaohuaEvent } from './taohuaTrack'

export type TrackName =
  | typeof conversionEvents[number]
  | TaohuaEvent
  | 'page_view'
  | 'paipan_cta_click'
  | 'paipan_submit'
  | 'preview_view'
  | 'pay_click'
  // 付费墙曝光 / 点击（2026-11-17）：拆开「看见了入口」与「点了购买」，props 带 module/locale/sku/slot
  | 'chart_paywall_view'
  | 'chart_paywall_click'
  // 站内视频嵌入（2026-11-21）：poster 点击，props 带 page_path/video_id/locale/slot
  | 'video_poster_click'
  // 表单曝光（2026-11-30）：回答「表单在首屏但没被看到」还是「看到了没碰」
  | 'form_view'
  // 文章阅读深度（2026-11-30）：25/50/75/100%，props 带 pct/slug
  | 'article_scroll'

export interface TrackProps {
  /** 模块/商品等短标识，值必须是短字符串（服务端会限制长度） */
  [key: string]: string | number | boolean | undefined
}

const SID_KEY = 'ml_sid' // 旧版纯字符串，仅用于迁移
const SESS_KEY = 'ml_sess' // { sid, at }，2026-11-30 起
const TOUCH_KEY = 'ml_touch'
const REF_KEY = 'ml_ref'
const LANDING_KEY = 'ml_lp'
/** 30 分钟无事件视为新会话；活跃会话每次上报都会续期 */
const SESSION_IDLE_MS = 30 * 60 * 1000

interface SessionRec {
  sid: string
  at: number
}

let lastPageView: { path: string; at: number } | null = null
let pageViewCount = 0
/** 隐私模式下 localStorage 不可用：至少保证同一页面内 sid 一致 */
let memorySid = ''

function newSid(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function readSession(): SessionRec | null {
  const local = safeLocal()
  if (!local) return memorySid ? { sid: memorySid, at: Date.now() } : null
  try {
    const raw = local.getItem(SESS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SessionRec>
      if (parsed && typeof parsed.sid === 'string' && parsed.sid && typeof parsed.at === 'number') {
        return { sid: parsed.sid, at: parsed.at }
      }
    }
    // 迁移旧版：沿用已有 sid，但把 at 设为现在，避免上线瞬间把所有活跃用户切开
    const legacy = local.getItem(SID_KEY)
    if (legacy) return { sid: legacy, at: Date.now() }
  } catch {
    // 缓存损坏：按无会话处理
  }
  return null
}

function writeSession(rec: SessionRec): void {
  memorySid = rec.sid
  const local = safeLocal()
  if (!local) return
  try {
    local.setItem(SESS_KEY, JSON.stringify(rec))
    // 迁移完成后不再保留旧键，避免隐私政策里的 storage 清单对不上
    local.removeItem(SID_KEY)
  } catch {
    // 隐私模式：忽略
  }
}

function clearFirstTouch(): void {
  const session = safeSession()
  if (!session) return
  try {
    session.removeItem(TOUCH_KEY)
    session.removeItem(LANDING_KEY)
  } catch {
    // 隐私模式：忽略
  }
}

/** 读取会话 id（不轮换）；不存在则新建 */
export function sessionId(): string {
  const existing = readSession()
  if (existing) return existing.sid
  const created = { sid: newSid(), at: Date.now() }
  writeSession(created)
  return created.sid
}

/**
 * 会话边界（2026-11-30）：只在路由变化时调用。
 * 超过 30 分钟没有事件就换新 sid，并清掉本次会话的首次触达/落地页，
 * 否则跨天的 sid 会把两次访问粘成一条漏斗。
 */
export function ensureSession(): string {
  const now = Date.now()
  const existing = readSession()
  if (!existing) {
    const created = { sid: newSid(), at: now }
    writeSession(created)
    return created.sid
  }
  if (now - existing.at > SESSION_IDLE_MS) {
    const created = { sid: newSid(), at: now }
    writeSession(created)
    clearFirstTouch()
    return created.sid
  }
  existing.at = now
  writeSession(existing)
  return existing.sid
}

/** 每次上报续期，避免活跃会话被误判为空闲 */
function touchSession(): void {
  const existing = readSession()
  if (!existing) return
  existing.at = Date.now()
  writeSession(existing)
}

function safeSession(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

function safeLocal(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}



interface Touch {
  source: string
  medium: string
  campaign: string
  referrer: string
}

/**
 * 首次触达归因：本次会话第一次落地页上的 utm_* 与 referrer。
 * 后续页面切换（含站内跳转）沿用同一份，避免把「站内跳转」误记成新来源。
 */
export function firstTouch(search?: string): Touch {
  const session = safeSession()
  const current: Touch = {
    source: '',
    medium: '',
    campaign: '',
    referrer: '',
  }
  if (typeof document !== 'undefined') current.referrer = document.referrer.slice(0, 300)
  if (search) {
    const sp = new URLSearchParams(search)
    current.source = (sp.get('utm_source') || '').slice(0, 80)
    current.medium = (sp.get('utm_medium') || '').slice(0, 80)
    current.campaign = (sp.get('utm_campaign') || '').slice(0, 120)
  }

  if (!session) return current
  const cached = session.getItem(TOUCH_KEY)
  if (cached) {
    try {
      const parsed = JSON.parse(cached) as Touch
      return { source: parsed.source || '', medium: parsed.medium || '', campaign: parsed.campaign || '', referrer: parsed.referrer || '' }
    } catch {
      // 缓存损坏则按本次重新写入
    }
  }
  try {
    session.setItem(TOUCH_KEY, JSON.stringify(current))
  } catch {
    // 隐私模式写入失败：本次仍可用，只是不跨页
  }
  return current
}

/** 记住分享者带来的 ref 码（首次写入后不再覆盖，防止被后续链接改写归因） */
export function rememberRef(search?: string): void {
  const local = safeLocal()
  if (!local || !search) return
  try {
    if (local.getItem(REF_KEY)) return
    const ref = (new URLSearchParams(search).get('ref') || '').slice(0, 32)
    if (ref) local.setItem(REF_KEY, ref)
  } catch {
    // 隐私模式：忽略
  }
}

/**
 * 本次会话的首次落地页（2026-11-11）：用于把「排盘提交」归因回真正带来这个人的页面。
 * 现状问题：paipan_submit 只在首页表单触发，path 恒为 '/'，无法区分是 2028 生肖页还是文章页送来的。
 * 口径：会话内第一次调用时写入，之后不再覆盖；只在 sessionStorage，不落库、不跨标签页。
 */
export function landingPath(): string {
  const session = safeSession()
  if (!session) return ''
  try {
    const cached = session.getItem(LANDING_KEY)
    if (cached) return cached
    if (typeof window === 'undefined') return ''
    const lp = window.location.pathname.slice(0, 120)
    session.setItem(LANDING_KEY, lp)
    return lp
  } catch {
    // 隐私模式写入失败：本次返回空，不影响上报
    return ''
  }
}

/**
 * 本地/内网环境判定（2026-11-11）：本地开发也在写生产 events 表，已污染 4 个开发会话。
 * 命中即不发请求——不改配置、不解密密钥，只在发送前拦一层。
 * 覆盖 localhost、回环、常见私网段与 *.local；线上域名不受影响。
 */
function isLocalHost(hostname: string): boolean {
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '0.0.0.0' || hostname === '::1') return true
  if (hostname.endsWith('.local')) return true
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true
  if (/^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(hostname)) return true
  return false
}

function navigationKind(): string {
  if (pageViewCount > 0) return 'route'
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    const t = nav?.type
    if (t === 'navigate' || t === 'reload' || t === 'back_forward' || t === 'prerender') return t
  } catch {
    // 老浏览器：退回 navigate
  }
  return 'navigate'
}

/** 上报一个事件（fire-and-forget，永不影响主流程） */
export function track(name: TrackName, props?: TrackProps): void {
  if (typeof window === 'undefined') return
  // 本地开发不写生产库：白名单拦截，静默返回
  if (isLocalHost(window.location.hostname)) return
  try {
    const sid = sessionId()
    if (!sid) return
    let eventProps: TrackProps = props ?? {}
    if (name === 'page_view') {
      const path = window.location.pathname
      const now = Date.now()
      // 1 秒内同路径只记一次：去掉技术性重复（双触发/重定向），
      // 但 3 秒以上的真实刷新/重进不合并。
      if (lastPageView && lastPageView.path === path && now - lastPageView.at < 1000) return
      lastPageView = { path, at: now }
      eventProps = { ...eventProps, nav: navigationKind() }
      pageViewCount++
    }
    touchSession()
    const touch = firstTouch(window.location.search)
    // 排盘提交自动带上首次落地页，避免每个调用点各传一遍（也保证历史调用点不改）
    const finalProps: TrackProps = name === 'paipan_submit' ? { ...eventProps, src: landingPath() } : eventProps
    const payload = JSON.stringify({
      name,
      sid,
      path: window.location.pathname.slice(0, 200),
      utm: { source: touch.source, medium: touch.medium, campaign: touch.campaign },
      referrer: touch.referrer,
      props: finalProps,
    })

    if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
      // Blob 显式声明 JSON：服务端 req.json() 才能按 JSON 解析
      if (navigator.sendBeacon('/api/track', new Blob([payload], { type: 'application/json' }))) return
    }
    void fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {})
  } catch {
    // 埋点失败静默
  }
}
