// ─────────────────────────────────────────────────────────────
// Waffo Pancake 支付 SDK 服务端封装（@waffo/pancake-ts@0.25.0）
//
// ★★ 本文件【仅限服务端】：
//   · 只允许被 app/api/** 的 route handler / server-only 模块 import；
//   · WAFFO_PRIVATE_KEY 绝不能进客户端 bundle，因此本文件不允许任何 client
//     component 引用，也绝不要把环境变量加 NEXT_PUBLIC_ 前缀。
// ─────────────────────────────────────────────────────────────
import { WaffoPancake, verifyWebhook } from '@waffo/pancake-ts'
import type {
  CreateCheckoutSessionParams,
  WebhookEvent,
  WebhookEventData,
} from '@waffo/pancake-ts'
import { checkoutLanguage } from './locale'

// 双保险：万一被误打进客户端，模块加载即炸（不泄露任何密钥）
if (typeof window !== 'undefined') {
  throw new Error('src/lib/waffo.ts 仅限服务端使用，禁止在客户端引用')
}

// 客户付款门户（改卡/查账单），任务书 §5.7 统一入口；定义在同构模块 waffo-products.ts
export { WAFFO_PORTAL_URL } from './waffo-products'

// Webhook 时间窗：任务书 §7.2 要求 45 分钟（2700000ms）。
// SDK 0.25.0 类型默认值已是 2700000，但这里显式钉死，不依赖默认值漂移。
export const WAFFO_WEBHOOK_TOLERANCE_MS = 45 * 60 * 1000

interface WaffoConfig {
  merchantId: string
  privateKey: string
  storeId: string
  appUrl: string
}

// 读取并校验配置；缺任一项即【明确报错】，不允许裸 500 静默继续
function readWaffoConfig(): WaffoConfig {
  const merchantId = process.env.WAFFO_MERCHANT_ID?.trim()
  const privateKey = process.env.WAFFO_PRIVATE_KEY?.trim()
  const storeId = process.env.WAFFO_STORE_ID?.trim()
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim()
  const missing: string[] = []
  if (!merchantId) missing.push('WAFFO_MERCHANT_ID')
  if (!privateKey) missing.push('WAFFO_PRIVATE_KEY')
  if (!storeId) missing.push('WAFFO_STORE_ID')
  if (!appUrl) missing.push('NEXT_PUBLIC_APP_URL')
  if (missing.length > 0) {
    throw new Error(
      `Waffo 支付未配置：缺少环境变量 ${missing.join('、')}。请在 .env.local（本地）或 Vercel 后台（线上）补齐，见 .env.example。`,
    )
  }
  // 上面已逐项校验非空，这里断言收窄
  return {
    merchantId: merchantId as string,
    privateKey: privateKey as string,
    storeId: storeId as string,
    appUrl: appUrl as string,
  }
}

let client: WaffoPancake | null = null

// SDK 单例；首次使用时才构造（测试模式身份由 API Key 自行决定，无需额外参数）
export function getWaffo(): WaffoPancake {
  if (client) return client
  const cfg = readWaffoConfig()

  // 服务端出口按【显式设置】走代理（与 createServerSupabase 同理：Node 默认不吃系统代理，直连被墙）
  // ★ 绝不写死本地地址 fallback（HANDOFF-24）：setGlobalDispatcher 指向不存在的代理时
  //   本身不抛错，但之后所有请求 ECONNREFUSED（2026-10-12 实测确认）；
  //   Vercel 上没有 7897 端口 → 写死 fallback 上线即全挂。本机开发设 HTTPS_PROXY，生产绝不设。
  const proxyUrl = process.env.HTTPS_PROXY || process.env.HTTP_PROXY
  if (typeof window === 'undefined' && proxyUrl) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { ProxyAgent, setGlobalDispatcher } = require('undici')
      setGlobalDispatcher(new ProxyAgent(proxyUrl))
    } catch (e) {
      console.warn('[waffo] undici 代理配置失败，将直连:', (e as Error).message)
    }
  }

  client = new WaffoPancake({
    merchantId: cfg.merchantId,
    privateKey: cfg.privateKey,
  })
  return client
}

export function getWaffoStoreId(): string {
  return readWaffoConfig().storeId
}

export function getAppUrl(): string {
  return readWaffoConfig().appUrl
}

// ── Webhook 验签（任务书 §7.2）──────────────────────────────
// 必须由调用方传入【原始 request.text() 字符串】，禁止 request.json() 后重序列化。
// 公钥由 SDK 按事件 mode 自动选择（省略 options 时先试 prod 再 test），
// 同时支持经环境变量覆盖（WAFFO_WEBHOOK_TEST_PUBLIC_KEY / ..._PROD_...）。
export function verifyWaffoEvent(
  rawBody: string,
  signatureHeader: string,
): WebhookEvent<WebhookEventData> {
  return verifyWebhook(rawBody, signatureHeader, {
    // 对称 ±45 分钟时钟窗（SDK 默认 futureToleranceMs 仅 60 秒，会误伤时钟略快的投递；
    // 任务书 §7.2 明确要求 ±45min 容差，故两侧都钉成 45 分钟）
    toleranceMs: WAFFO_WEBHOOK_TOLERANCE_MS,
    futureToleranceMs: WAFFO_WEBHOOK_TOLERANCE_MS,
  })
}

// ── 生产环境测试模式回调拦截（2026-12-01）────────────────────
// 背景：2026-10 接入期使用 Waffo 测试模式，测试回调被当成真实事件落库，
//       造成 24 条无法归属生产交易的 webhook。此后生产环境只接受 mode=prod。
// 判定口径：
//   · 生产 = VERCEL_ENV=production；本地/无 VERCEL_ENV 时回退 NODE_ENV=production
//   · Preview（VERCEL_ENV=preview）不拦截，便于联调
//   · 仅明确 mode==='test' 才拒绝；缺字段/未知值放行，避免误杀真实回调
export function shouldRejectTestModeEvent(
  event: Pick<WebhookEvent, 'mode'>,
  runtime: { nodeEnv?: string; vercelEnv?: string } = {
    nodeEnv: process.env.NODE_ENV,
    vercelEnv: process.env.VERCEL_ENV,
  },
): boolean {
  const isProductionRuntime = runtime.vercelEnv
    ? runtime.vercelEnv === 'production'
    : runtime.nodeEnv === 'production'
  return isProductionRuntime && event.mode === 'test'
}

// ── createSession 入参构造（纯函数，便于离线行为断言）─────────
export interface CheckoutParamsInput {
  productId: string
  orderMerchantExternalId: string // MC-<userId>-<ts>，≤128 字符（SDK 会校验）
  buyerEmail: string
  /** ★ 游客结账（2026-11-17）：游客单没有 userId，metadata 里改传 guestOrderId */
  userId?: string
  /** ★ 游客订单 id：非空即游客单，webhook 据此分流（阶段 C 接入） */
  guestOrderId?: string
  sku: string
  // ★ 命盘关联（HANDOFF-命书一份一付 §3.1）：随 metadata 透传给 webhook 落账写 payments.chart_id。
  //   走 metadata 不改单号格式（MC-<userId>-<ts> 已实测 54 字符，塞 UUID 36 字符会逼近 128 上限）。
  //   webhook 落账前会校验归属（§3.2），此处只透传不信任。
  chartId?: string
  /**
   * ★ 支付成功后要回到的【站内路径】（2026-10-18 修复）：模块（紫微/合婚/地理/年运）
   *   购买后应回原模块页看已解锁内容，而不是被统一扔去 /chart（真实事故）。
   *   仅接受以 / 开头的站内绝对路径（非 //），其余一律丢弃——防开放重定向。
   */
  returnTo?: string
  /**
   * 收银台语言（OutputLocale 或任意原生写法，由 lib/locale 归一）。
   * ★ 缺省 = zh-Hans，与旧行为逐字一致；繁体入口（/tw）传 zh-Hant → 收银台 zh-Hant-TW。
   */
  locale?: unknown
  /**
   * ★ 游客结账（2026-11-17）：成功页落点。
   *   登录用户的落点仍由 returnTo 推导（逐字不变）；游客没有 returnTo，由调用方显式指定。
   *   只接受三个已知站点路径，其余忽略。
   */
  successPath?: string
  appUrl: string
  storeId: string
}

export type WaffoCheckoutParams = CreateCheckoutSessionParams & {
  // SDK 0.25.0 的 .d.ts 漏声明 storeId，但运行时 create-session 原样透传，
  // 且同包资源（auth 等）均接收 STO_ 前缀 storeId；任务书要求显式带上店铺身份。
  storeId?: string
}

export function buildCheckoutParams(input: CheckoutParamsInput): WaffoCheckoutParams {
  const base = new URL(input.appUrl)
  const isLoopback = ['localhost', '127.0.0.1', '::1'].includes(base.hostname)
  // 生产/隧道必须是 https；仅允许本机 http 开发地址例外
  if (base.protocol !== 'https:' && !isLoopback) {
    throw new Error(
      `NEXT_PUBLIC_APP_URL 必须是 https 绝对地址（当前：${input.appUrl}）；本地联调请填 cloudflared/ngrok 的 https 隧道地址。`,
    )
  }
  // ★ successUrl 带回 sku 与 returnTo（2026-10-18 修复）：
  //   · sku —— 成功页据此轮询【正确商品】的权益（旧实现只轮询 fatebook，买紫微永远等不到）
  //   · returnTo —— 成功页据此把用户送回原模块页看已解锁内容
  //   两者都经 encodeURIComponent；returnTo 只收站内相对路径（非 //），防开放重定向。
  const rawReturnTo = (input.returnTo ?? '').trim()
  const safeReturnTo =
    rawReturnTo.startsWith('/') && !rawReturnTo.startsWith('//') ? rawReturnTo : ''
  const successQuery =
    `ref=${encodeURIComponent(input.orderMerchantExternalId)}` +
    `&sku=${encodeURIComponent(input.sku)}` +
    (safeReturnTo ? `&returnTo=${encodeURIComponent(safeReturnTo)}` : '')
  // 语言层：英文树的购买回到 /en/checkout/success；简体/繁体仍回 /checkout/success。
  // 只改成功页落点，不改鉴权、权益判定或支付参数。
  // ★ 游客单（2026-11-17）：没有 returnTo，由调用方显式传 successPath（仅允许下列三个路径）。
  const GUEST_SUCCESS_PATHS = new Set(['/checkout/success', '/tw/checkout/success', '/en/checkout/success'])
  const explicitSuccessPath =
    typeof input.successPath === 'string' && GUEST_SUCCESS_PATHS.has(input.successPath)
      ? input.successPath
      : ''
  const successPath = explicitSuccessPath
    ? explicitSuccessPath
    : safeReturnTo.startsWith('/en/')
      ? '/en/checkout/success'
      : safeReturnTo.startsWith('/tw/')
        ? '/tw/checkout/success'
        : '/checkout/success'
  const successUrl = `${base.origin}${successPath}?${successQuery}`
  // ★ 支付方式（2026-11-14）：不再传 includePaymentMethods。
  //   传白名单 ['card'] 会把 Apple Pay / Google Pay 挡在外面；显式列三种又在「渠道侧未开通」
  //   时多一层 400/静默隐藏的不确定性。SDK 契约是「两者都不传 → 按币种给全量」，
  //   USD 一次性/订阅的矩阵本身就是 card + applepay + googlepay，所以交给平台决定最稳。
  //   ★ 不要传 billingDetail：它会按账单国家收缩可选方式，同样会把钱包挤掉。
  return {
    storeId: input.storeId,
    productId: input.productId,
    currency: 'USD',
    buyerEmail: input.buyerEmail.trim().toLowerCase(),
    language: checkoutLanguage(input.locale),
    orderMerchantExternalId: input.orderMerchantExternalId,
    metadata: {
      // metadata 值必须是字符串（SDK 类型 Record<string,string>）
      // ★ 登录用户照旧带 userId（缺省时不写该键，游客单不带空串 userId，
      //   避免 webhook 把空串当成"有用户"而走到错误分支）
      ...(input.userId ? { userId: input.userId } : {}),
      sku: input.sku,
      // ★ 命盘关联（HANDOFF-命书一份一付 §3.1）：空串=未关联（webhook 落账时写 NULL）
      chartId: input.chartId ?? '',
      // ★ 游客单标识（2026-11-17）：webhook 见 mode=guest 走游客入账分支（阶段 C）
      ...(input.guestOrderId ? { mode: 'guest', guestOrderId: input.guestOrderId } : {}),
    },
    successUrl,
  }
}
