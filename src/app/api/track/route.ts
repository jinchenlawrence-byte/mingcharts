// 埋点上报接口（2026-10-21）：前端 sendBeacon 直接打这里，写入 events 表。
// ★ 安全口径：
//   · events 表开了 RLS 且【零策略】，只有 service_role 能写，客户端拿到 anon key 也写不进去；
//   · 本接口只接受白名单事件名 + 短标量 props，拒绝嵌套对象，避免被当作免费存储刷容量；
//   · 任何写库失败都返回 success（埋点不能影响主流程，也不能给攻击者反馈）。
import { NextRequest, NextResponse } from 'next/server'
import { createServerSupabase } from '@/lib/supabase'

import { conversionEvents } from '@/lib/conversionEvents'
import { TAOHUA_EVENTS, isTaohuaEvent, sanitizeTaohuaProps } from '@/lib/taohuaTrack'

const noProps = new Set<string>(conversionEvents)
const ALLOWED = new Set([
  ...conversionEvents,
  ...TAOHUA_EVENTS,
  'page_view',
  'paipan_cta_click',
  'paipan_submit',
  'preview_view',
  'pay_click',
  // 付费墙曝光 / 点击（2026-11-17）
  'chart_paywall_view',
  'chart_paywall_click',
  // 站内视频嵌入 poster 点击（2026-11-21）
  'video_poster_click',
  // 表单曝光 / 文章阅读深度（2026-11-30）
  'form_view',
  'article_scroll',
])

function clipString(value: unknown, max: number): string | undefined {
  return typeof value === 'string' ? value.slice(0, max) : undefined
}

export async function POST(req: NextRequest) {
  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ success: false }, { status: 400 })
  }

  const name = clipString(body?.name, 40)
  const sid = clipString(body?.sid, 64)
  if (!name || !ALLOWED.has(name) || !sid) {
    return NextResponse.json({ success: false }, { status: 400 })
  }

  // props 只留短标量（最多 8 个键），字符串截断到 120 字符
  const props: Record<string, string | number | boolean> = {}
  if (isTaohuaEvent(name)) {
    // 桃花工具：只接受白名单键值（src / dest / reason），其余一律丢弃
    Object.assign(props, sanitizeTaohuaProps(name, body?.props))
  } else {
    const rawProps = noProps.has(name) ? undefined : body?.props
    if (rawProps && typeof rawProps === 'object' && !Array.isArray(rawProps)) {
      for (const [key, value] of Object.entries(rawProps).slice(0, 8)) {
        const k = key.slice(0, 32)
        if (typeof value === 'string') props[k] = value.slice(0, 120)
        else if (typeof value === 'number' && Number.isFinite(value)) props[k] = value
        else if (typeof value === 'boolean') props[k] = value
      }
    }
  }

  try {
    const supabase = createServerSupabase()
    await supabase.from('events').insert({
      sid,
      name,
      path: clipString(body?.path, 200) ?? null,
      // 首次触达归因（会话内固定），由前端计算后随事件上送
      utm_source: clipString(body?.utm?.source, 80) || null,
      utm_medium: clipString(body?.utm?.medium, 80) || null,
      utm_campaign: clipString(body?.utm?.campaign, 120) || null,
      referrer: clipString(body?.referrer, 300) || null,
      props,
    })
  } catch {
    // 静默：表未创建、网络失败等都不向调用方报错
  }

  return NextResponse.json({ success: true })
}
