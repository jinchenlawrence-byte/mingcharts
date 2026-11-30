import { NextRequest, NextResponse, after } from 'next/server'
import { createServerSupabase } from '@/lib/supabase'
import { verifyWaffoEvent, shouldRejectTestModeEvent } from '@/lib/waffo'
import { createWaffoRepo, annotateProcessedWebhook, type ProcessedWebhookAttribution } from '@/lib/waffo-repo'
import { handleWaffoEvent, buildPaidPaymentRow } from '@/lib/waffo-events'
import { readGuestOrderEvent, handleGuestOrderEvent } from '@/lib/guestWaffo'
import { generateGuestFatebookReport } from '@/lib/guestReport'
import { ensureFatebookReportByAdmin } from '@/lib/reportSave'
import { isPartnerPack } from '@/lib/pricing'
import { creditPartnerPurchase, clawbackPartnerUnits } from '@/lib/partnerCredits'

/**
 * 渠道事件 → processed_webhooks 对账字段（2026-11-30）。
 * 只取定位信息（单号/金额/邮箱），不存完整 payload；resolution 由处理结果决定。
 */
function eventAttribution(
  event: {
    eventId: string
    data: {
      orderId?: string
      paymentId?: string
      orderMerchantExternalId?: string
      buyerEmail?: string
      chargedAmount?: string
    }
  },
  resolution: ProcessedWebhookAttribution['resolution'],
  notes: string,
): ProcessedWebhookAttribution {
  const amount = Number(event.data.chargedAmount)
  return {
    orderId: event.data.orderId ?? null,
    // 退款/订阅事件不一定带 paymentId，但订单完成/扣款事件的 eventId 就是 PAY_ 单号
    paymentId: event.data.paymentId ?? (event.eventId.startsWith('PAY_') ? event.eventId : null),
    orderMerchantExternalId: event.data.orderMerchantExternalId ?? null,
    buyerEmail: event.data.buyerEmail ?? null,
    amount: Number.isFinite(amount) ? amount : null,
    resolution,
    notes,
  }
}

// POST /api/webhooks/waffo —— Waffo 支付回调（本任务核心）
//
// 顺序固定：① 取【原始】body → ② 验签（不过即 401）→ ③ 幂等落库 → ④ 回 200。
// 对未处理事件也必须回 200：回非 2xx 只会触发官方无意义重试（3 次后丢弃）。
export async function POST(request: NextRequest) {
  // ★★★ 必须是 request.text() 原文：签名是对原始字节算的，
  // request.json() 再 JSON.stringify 会改变空白/键序，验签必挂。
  const rawBody = await request.text()
  const signature = request.headers.get('x-waffo-signature')

  let event
  try {
    event = verifyWaffoEvent(rawBody, signature ?? '')
  } catch (e) {
    console.warn('[waffo-webhook] 验签失败:', e instanceof Error ? e.message : String(e))
    return new NextResponse('Invalid signature', { status: 401 })
  }

  // ── 生产环境拒收测试模式回调（2026-12-01）───────────────────────────────
  // ★ 必须在任何落库/发权益之前拦截。验签通过对 test 公钥同样成立，
  //   若不拦，测试单会再次写进 payments / processed_webhooks。
  // ★ 回 200 而非 4xx：非 2xx 会触发官方无意义重试；这里只“不处理”，不是失败。
  if (shouldRejectTestModeEvent(event)) {
    console.warn(
      `[waffo-webhook] 生产环境拒收测试模式回调 ${event.eventType}/${event.eventId} mode=${event.mode}`,
    )
    return NextResponse.json({ received: true, ignored: 'test_mode' })
  }

  // ── 游客单分流（先付款后注册 · 阶段 C，2026-11-17）─────────────────────
  // ★ 位置纪律：必须在 handleWaffoEvent 之前；游客事件在这里提前 return，
  //   下面登录用户的整段逻辑（含全部 result.kind 分支）逐字不变。
  // ★ 生成不在请求内做：Waffo 窗口只有 10s，先快速落账并在 after() 里生成，
  //   失败/卡住由 /api/cron/guest-orders 补偿。
  const guestRead = readGuestOrderEvent(event)
  if (guestRead) {
    const { eventType, eventId } = event
    if (guestRead.kind === 'guest_invalid') {
      console.error(
        `[waffo-webhook] ★游客事件不合法（未落账，需人工核查） ${eventType}/${eventId}: ${guestRead.reason}`,
      )
      return NextResponse.json({ received: true })
    }
    try {
      const admin = createServerSupabase()
      const guestResult = await handleGuestOrderEvent(
        event,
        guestRead.order,
        admin,
        createWaffoRepo(admin),
      )
      switch (guestResult.kind) {
        case 'guest_paid': {
          console.info(
            `[waffo-webhook] 游客支付已落账 ${eventType}/${eventId} guest=${guestResult.guestOrderId}` +
              `${guestResult.amountMismatch ? ' ★金额不符' : ''}`,
          )
          // 报告生成与渠道回调解耦：响应先回 200，生成在后台跑
          after(async () => {
            try {
              await generateGuestFatebookReport(admin, guestResult.guestOrderId)
            } catch (err) {
              console.error(
                `[waffo-webhook] ★游客命书生成异常（cron 会补偿） guest=${guestResult.guestOrderId}:`,
                err,
              )
            }
          })
          break
        }
        case 'guest_refunded':
          console.info(
            `[waffo-webhook] 游客退款已处理 ${eventType}/${eventId} guest=${guestResult.guestOrderId} affected=${guestResult.affected}`,
          )
          break
        case 'guest_duplicate':
          console.info(`[waffo-webhook] 游客重复事件已忽略 ${eventType}/${eventId}`)
          break
        case 'guest_ignored':
          console.info(`[waffo-webhook] 游客单未处理的事件类型 ${eventType}/${eventId}`)
          break
        case 'guest_invalid':
          console.error(
            `[waffo-webhook] ★游客事件未落账（需人工核查） ${eventType}/${eventId} guest=${guestRead.order.guestOrderId}: ${guestResult.reason}`,
          )
          break
      }
      // ★ 2026-11-30 对账：把渠道单号/金额/买家与处理结果回填到 processed_webhooks
      if (guestResult.kind !== 'guest_duplicate') {
        const resolution: ProcessedWebhookAttribution['resolution'] =
          guestResult.kind === 'guest_paid' ? 'guest_matched'
            : guestResult.kind === 'guest_refunded' ? (guestResult.affected > 0 ? 'guest_matched' : 'unresolved')
              : 'unresolved'
        await annotateProcessedWebhook(
          admin,
          eventType,
          eventId,
          eventAttribution(event, resolution, `guest:${guestResult.kind}`),
        )
      }
      return NextResponse.json({ received: true })
    } catch (e) {
      console.error('[waffo-webhook] 游客事件处理失败（将依赖平台重试）:', e)
      return NextResponse.json({ error: 'processing failed' }, { status: 500 })
    }
  }

  // 直接 await 而非 after() 后台处理：落库只有两条快速 INSERT（远小于官方 10s 窗口），
  // 且 DB 故障时需要让响应为 5xx 触发 Waffo 重试——先回 200 再后台失败会永久丢事件。
  try {
    const admin = createServerSupabase()
    const repo = createWaffoRepo(admin)
    const result = await handleWaffoEvent(event, repo)
    const { eventType, eventId } = event
    const orderId = event.data?.orderId
    switch (result.kind) {
      case 'inserted': {
        console.info(`[waffo-webhook] 支付已落账 ${eventType}/${eventId} order=${orderId}`)
        // ★ 已购命书进「我的报告」（2026-10-18）：落账成功后把命书以 kind=fatebook
        //   行写入 reports（cache_key=chartId 幂等）。查 charts 行取出生信息拼标题；
        //   失败仅记日志不阻断（对账兜底：unlock 回写时还会补插）。
        try {
          const { userId, chartId } = result
          if (userId && chartId) {
            const admin = createServerSupabase()
            const { data: chartRow } = await admin
              .from('charts')
              .select('gender,birth_year,birth_month,birth_day,birth_hour')
              .eq('id', chartId)
              .maybeSingle()
            if (chartRow) {
              await ensureFatebookReportByAdmin(admin, userId, chartId, {
                year: chartRow.birth_year,
                month: chartRow.birth_month,
                day: chartRow.birth_day,
                hour: chartRow.birth_hour,
                gender: chartRow.gender
              })
            }
          }
        } catch (reportErr) {
          console.warn('[waffo-webhook] reports 命书行写入失败（不阻断）:', reportErr)
        }

        // ★ 伙伴报告包入账（白标 v1，2026-10-22）：买的是"份数"，不是报告权益。
        //   幂等键 = 支付单号（PAY_xxx），webhook 重试不会重复加额度。
        //   ★ 入账失败必须记 error 级日志：这是"钱收了、额度没记"的唯一信号，
        //     且这里【不抛错】—— 抛错会让 Waffo 重试并被 processed_webhooks 判为已处理，
        //     反而更难补。处置方式是按日志里的 eventId/orderId 人工补账。
        try {
          const paidRow = buildPaidPaymentRow(event.data)
          const sku = paidRow?.sku ?? ''
          if (paidRow?.user_id && isPartnerPack(sku)) {
            const credited = await creditPartnerPurchase(createServerSupabase(), {
              userId: paidRow.user_id,
              sku,
              ref: paidRow.transaction_id,
              paidUSD: paidRow.amount,
            })
            if (credited.priceWarning) {
              console.error(`[waffo-webhook] ★价格不符：${credited.priceWarning} order=${orderId}`)
            }
            console.info(
              `[waffo-webhook] 伙伴额度入账 ${sku} +${credited.credited} 份` +
              `${credited.duplicate ? '（重复回调，未重复加）' : ''} · 余额 ${credited.balance}`,
            )
          }
        } catch (creditErr) {
          console.error(
            `[waffo-webhook] ★伙伴额度入账失败（需人工补账）${eventType}/${eventId} order=${orderId}:`,
            creditErr instanceof Error ? creditErr.message : creditErr,
          )
        }
        break
      }
      case 'duplicate':
        console.info(`[waffo-webhook] 重复事件已忽略 ${eventType}/${eventId}`)
        break
      case 'payment_conflict':
        // 不同 eventId 但同一 PAY_ 单号：已授过权益，安全跳过
        console.warn(`[waffo-webhook] 交易号冲突，视为重复授予 ${eventType}/${eventId}`)
        break
      case 'ignored_missing_user':
        // ★ 告警级别：metadata 与业务单号都拿不到用户，无法补单。
        // 处置：人工按日志里的 eventId/orderId 在 Waffo Dashboard 查买家邮箱，
        // 对账后手工 INSERT payments（任务书 §5.3 ②）。
        console.error(
          `[waffo-webhook] ★需人工补单：事件缺少用户归属 ${eventType}/${eventId} order=${orderId}`,
        )
        break
      case 'ignored_invalid_payload':
        console.error(
          `[waffo-webhook] ★需人工核查：载荷异常（${result.reason}） ${eventType}/${eventId} order=${orderId}`,
        )
        break
      case 'ignored_event':
        // 无需动库的事件（退款/终止/逾期/套餐变更…）：只留日志。
        // ★ 订阅行为判定集中在 src/lib/waffo-events.ts 的 subscriptionStateFromEvent
        //   （activated+payment_succeeded 双发；canceling 不撤销、canceled 才撤销；
        //    refund.failed 不撤销 —— 三条陷阱均有注释与断言守护）。
        console.info(`[waffo-webhook] 未处理事件类型，仅记录 ${eventType}/${eventId} order=${orderId}`)
        break
      case 'payment_refunded': {
        // ★ 2026-10-21 退款域：一次性流水已置 refunded → 权益自动失效。
        //   affected=0 需人工核查：可能是订阅扣款的退款（不撤会员，属预期），
        //   或退款事件早于 order.completed 到达（渠道乱序，需补处理）。
        if (result.affected > 0) {
          console.info(
            `[waffo-webhook] 退款已撤销权益 ${eventType}/${eventId} affected=${result.affected} order=${orderId}`,
          )

          // ★ 伙伴包退款冲抵额度（2026-10-22）：报告权益靠 payments.status 自动失效，
          //   但额度是另一本账（partner_credits），必须显式冲抵，否则「退了钱、额度还在」。
          //   幂等键 = 原支付单号（退款事件重投不会重复冲抵）。
          //   ★ 允许扣成负数：退款是客户拿回钱，不论额度是否已用掉，这笔账都得记 ——
          //     拒绝扣减会让余额凭空多一笔，比负数更难查。负数=欠账，日志里点名让人跟进。
          try {
            const admin = createServerSupabase()
            const paymentId = event.data?.paymentId ?? null
            const externalId = event.data?.orderMerchantExternalId ?? null
            let query = admin
              .from('payments')
              .select('user_id,sku,transaction_id')
              .limit(1)
            query = paymentId
              ? query.eq('transaction_id', paymentId)
              : query.eq('order_merchant_external_id', externalId ?? '')
            const { data: payRow } = await query.maybeSingle()
            const sku = (payRow as { sku?: string } | null)?.sku ?? ''
            const payerId = (payRow as { user_id?: string } | null)?.user_id ?? ''
            const txId = (payRow as { transaction_id?: string } | null)?.transaction_id ?? ''
            if (payerId && txId && isPartnerPack(sku)) {
              const claw = await clawbackPartnerUnits(admin, { userId: payerId, sku, ref: txId })
              if (!claw.ok) {
                console.error(`[waffo-webhook] ★伙伴额度冲抵失败 ${sku} ${txId}: ${claw.error}`)
              } else {
                console.info(
                  `[waffo-webhook] 伙伴额度冲抵 ${sku} -${claw.clawed} 份` +
                  `${claw.duplicate ? '（重复退款事件，未重复冲抵）' : ''} · 余额 ${claw.balance}`,
                )
                if (claw.negative) {
                  console.error(
                    `[waffo-webhook] ★伙伴余额为负（欠账，需人工跟进） user=${payerId} 余额=${claw.balance} 份 tx=${txId}`,
                  )
                }
              }
            }
          } catch (clawErr) {
            console.error(
              `[waffo-webhook] ★伙伴额度冲抵异常（需人工补账）${eventType}/${eventId} order=${orderId}:`,
              clawErr instanceof Error ? clawErr.message : clawErr,
            )
          }
        } else {
          console.warn(
            `[waffo-webhook] ★退款未匹配到一次性流水（可能为订阅退款或事件乱序） ${eventType}/${eventId} order=${orderId}`,
          )
        }
        break
      }
      // ★ 档 C（2026-10-18）订阅事件动库结果
      case 'membership_updated':
        console.info(
          `[waffo-webhook] 会员变更已落库 ${eventType}/${eventId} action=${result.action} user=${result.userId} order=${orderId}`,
        )
        break
      case 'membership_recorded':
        console.info(
          `[waffo-webhook] 订阅扣款已落账 ${eventType}/${eventId} plan=${result.plan} user=${result.userId} order=${orderId}`,
        )
        break
    }

    // ★ 2026-11-30 对账：把渠道单号/金额/买家与处理结果回填到 processed_webhooks。
    //   duplicate 不覆盖（该行此前已处理并带自己的归属）；其余结果一律留痕，
    //   无法匹配付款的标 unresolved，供人工按单号去渠道侧核对。
    if (result.kind !== 'duplicate') {
      const resolution: ProcessedWebhookAttribution['resolution'] =
        result.kind === 'inserted' || result.kind === 'payment_conflict' || result.kind === 'membership_recorded'
          ? 'matched'
          : result.kind === 'payment_refunded'
            ? (result.affected > 0 ? 'matched' : 'unresolved')
            : 'unresolved'
      await annotateProcessedWebhook(
        admin,
        eventType,
        eventId,
        eventAttribution(event, resolution, `account:${result.kind}`),
      )
    }
  } catch (e) {
    // DB/基础设施故障：返 5xx 让 Waffo 按其策略重试
    console.error('[waffo-webhook] 处理失败（将依赖平台重试）:', e)
    return NextResponse.json({ error: 'processing failed' }, { status: 500 })
  }

  return NextResponse.json({ received: true })
}
