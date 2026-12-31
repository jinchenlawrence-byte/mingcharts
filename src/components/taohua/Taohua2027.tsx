'use client'

// 2027 丁未年桃花查詢（繁體）—— 免費、免登入、無 AI。
// 表單沿用 BirthPlacePicker 與 POST /api/paipan 的真太陽時校正與四柱回應；
// 判定全部走 src/lib/taohua2027.ts 的純函式，不在瀏覽器打包排盤引擎。
// 埋點只記落地、提交、成功、失敗、下游入口點擊與兩個已登記來源代碼。

import { useEffect, useReducer, useRef, useState } from 'react'
import Link from 'next/link'
import BirthPlacePicker from '@/components/BirthPlacePicker'
import type { BirthPlaceValue } from '@/components/BirthPlacePicker'
import { track } from '@/lib/track'
import { SKUS, formatPriceUSD } from '@/lib/pricing'
import {
  buildTaohuaPayload, evaluateTaohua2027, initialTaohuaUiState,
  submitTaohuaPaipan, taohuaInputFromChart, taohuaUiReducer, validateTaohuaForm,
  type TaohuaFormValues,
} from '@/lib/taohua2027'
import {
  createOnceGuard, createSubmitGate, taohuaSourceCode,
  type TaohuaDest, type TaohuaSource,
} from '@/lib/taohuaTrack'

const ANNUAL_PRICE = formatPriceUSD(SKUS.annual_report.priceUSD)
const FATEBOOK_PRICE = formatPriceUSD(SKUS.fatebook.priceUSD)

const DOWNSTREAM: Array<{ dest: TaohuaDest; label: string; desc: string; cta: string; href: string }> = [
  {
    dest: 'liunian',
    label: '單身',
    desc: `想先看 2027 年的整體節奏：年運報告以完整八字看事業、財運、感情、健康四個維度；可先免費試讀，再決定要不要解鎖（${ANNUAL_PRICE}/次）。`,
    cta: '查看年運報告內容',
    href: '/tw/liunian?year=2027',
  },
  {
    dest: 'hemun',
    label: '有對象',
    desc: '想了解兩個人的相處：合婚配對只要雙方生日，沒時辰也能合；先看夫妻宮沖合害刑、雙方日干五行與配偶星是否透干。',
    cta: '了解雙人合婚',
    href: '/tw/hemun',
  },
  {
    dest: 'mingshu',
    label: '長期關係',
    desc: `想看更完整的命局：命書報告以完整八字做十卷詳批，含婚姻感情、事業財運、大運流年等十大板塊（${FATEBOOK_PRICE}）。`,
    cta: '了解命書',
    href: '/tw/mingshu',
  },
]

export default function Taohua2027() {
  const [form, setForm] = useState<TaohuaFormValues>({
    year: '', month: '', day: '', hour: '', minute: '', gender: 1, hourUnknown: false,
  })
  const [birth, setBirth] = useState<BirthPlaceValue>({ mode: 'none' })
  const [state, dispatch] = useReducer(taohuaUiReducer, initialTaohuaUiState)
  const [src, setSrc] = useState<TaohuaSource | ''>('')

  const landGuard = useRef<(() => boolean) | null>(null)
  const submitGate = useRef<ReturnType<typeof createSubmitGate> | null>(null)
  if (!landGuard.current) landGuard.current = createOnceGuard()
  if (!submitGate.current) submitGate.current = createSubmitGate()

  useEffect(() => {
    const code = taohuaSourceCode(window.location.search)
    setSrc(code)
    // 嚴格模式下 effect 會跑兩次：用一次性守衛確保落地只記一次
    if (landGuard.current?.()) {
      track('taohua_land', code ? { src: code } : undefined)
    }
  }, [])

  const srcProps = src ? { src } : undefined

  function editForm(patch: Partial<TaohuaFormValues>) {
    setForm((prev) => ({ ...prev, ...patch }))
    dispatch({ type: 'edit' })
  }

  function editBirth(value: BirthPlaceValue) {
    setBirth(value)
    dispatch({ type: 'edit' })
  }

  async function runSubmit() {
    const gate = submitGate.current
    if (!gate) return
    await gate.run(async () => {
      const checked = validateTaohuaForm(form)
      if (!checked.ok) {
        dispatch({ type: 'submit_fail', message: checked.error, reason: 'validation' })
        track('taohua_fail', { ...(srcProps ?? {}), reason: 'validation' })
        return
      }
      dispatch({ type: 'submit_start' })
      track('taohua_submit', srcProps)
      const payload = buildTaohuaPayload(checked.parsed, birth)
      const outcome = await submitTaohuaPaipan(fetch, payload)
      if (!outcome.ok) {
        dispatch({ type: 'submit_fail', message: outcome.message, reason: outcome.reason })
        track('taohua_fail', { ...(srcProps ?? {}), reason: outcome.reason })
        return
      }
      const input = taohuaInputFromChart(outcome.chart, checked.parsed)
      const result = input ? evaluateTaohua2027(input) : null
      if (!result) {
        const message = '四柱資料不完整，無法判定；不會把缺值當成未命中，請重新填寫後再試一次。'
        dispatch({ type: 'submit_fail', message, reason: 'server' })
        track('taohua_fail', { ...(srcProps ?? {}), reason: 'server' })
        return
      }
      dispatch({ type: 'submit_success', result })
      track('taohua_success', srcProps)
    })
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    void runSubmit()
  }

  const r = state.result

  return (
    <div>
      <form id="taohua-form" onSubmit={onSubmit} className="hw-c-box mb-6 scroll-mt-20" noValidate>
        <h2 className="hw-c-secTitle">輸入出生資料</h2>
        <p className="text-sm text-ink-light mb-3">
          西元生日；時間以出生地鐘錶時間為準，系統會依出生地做真太陽時校正。時辰不確定可勾選「時辰不詳」。
        </p>

        <div className="grid grid-cols-3 gap-2 mb-3">
          <div>
            <label className="hw-f" htmlFor="taohua-year">出生年</label>
            <input id="taohua-year" type="number" inputMode="numeric" min={1900} max={2100} placeholder="1990"
              className="hw-c-input" value={form.year} disabled={state.loading}
              onChange={(e) => editForm({ year: e.target.value })} />
          </div>
          <div>
            <label className="hw-f" htmlFor="taohua-month">月</label>
            <input id="taohua-month" type="number" inputMode="numeric" min={1} max={12} placeholder="6"
              className="hw-c-input" value={form.month} disabled={state.loading}
              onChange={(e) => editForm({ month: e.target.value })} />
          </div>
          <div>
            <label className="hw-f" htmlFor="taohua-day">日</label>
            <input id="taohua-day" type="number" inputMode="numeric" min={1} max={31} placeholder="15"
              className="hw-c-input" value={form.day} disabled={state.loading}
              onChange={(e) => editForm({ day: e.target.value })} />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 mb-3">
          <div>
            <label className="hw-f" htmlFor="taohua-hour">時（0–23）</label>
            <input id="taohua-hour" type="number" inputMode="numeric" min={0} max={23} placeholder="10"
              className="hw-c-input" value={form.hour} disabled={form.hourUnknown || state.loading}
              onChange={(e) => editForm({ hour: e.target.value })} />
          </div>
          <div>
            <label className="hw-f" htmlFor="taohua-minute">分（選填）</label>
            <input id="taohua-minute" type="number" inputMode="numeric" min={0} max={59} placeholder="30"
              className="hw-c-input" value={form.minute} disabled={form.hourUnknown || state.loading}
              onChange={(e) => editForm({ minute: e.target.value })} />
          </div>
          <div>
            <label className="hw-f" htmlFor="taohua-gender">性別</label>
            <select id="taohua-gender" className="hw-c-input" value={form.gender} disabled={state.loading}
              onChange={(e) => editForm({ gender: parseInt(e.target.value, 10) as 1 | 0 })}>
              <option value={1}>男</option>
              <option value={0}>女</option>
            </select>
          </div>
        </div>

        <label className="flex items-start gap-2 text-sm font-semibold mb-3 cursor-pointer">
          <input type="checkbox" className="mt-1" checked={form.hourUnknown} disabled={state.loading}
            onChange={(e) => editForm({ hourUnknown: e.target.checked })} />
          <span>
            時辰不詳（不知道出生時間）
            <span className="block text-xs font-normal text-ink-light">
              勾選後只以年、月、日三柱判斷，不把假設的時柱當成命中證據。
            </span>
          </span>
        </label>

        <div className="mt-2">
          <BirthPlacePicker value={birth} onChange={editBirth} accent="blue" locale="zh-Hant" />
        </div>

        <button type="submit" disabled={state.loading} className="hw-c-btnBig mt-4 cursor-pointer disabled:opacity-60">
          {state.loading ? '推算中…' : '查看我的 2027 感情提示'}
        </button>
        <p className="text-xs text-ink-light mt-2">
          出生地用於真太陽時校正；不填則按北京時間。免登入，生辰只用於本次排盤，不會寫進網址或埋點。
        </p>

        {state.error && (
          <div role="alert" className="hw-alert hw-alert--danger mt-4">
            <i aria-hidden="true">!</i>
            <div>
              <p>{state.error}</p>
              <button type="button" onClick={() => void runSubmit()} disabled={state.loading}
                className="mt-2 underline font-bold cursor-pointer disabled:opacity-60">
                再試一次
              </button>
            </div>
          </div>
        )}
      </form>

      {r && (
        <section aria-live="polite" className="space-y-4">
          <div className="hw-c-box">
            <h2 className="hw-c-secTitle">你的 2027 丁未年桃花結果</h2>
            <div className="grid grid-cols-2 gap-3">
              <div className="hw-c-tile">
                <p className="text-xs text-ink-light">你的年支</p>
                <p className="text-2xl font-black">
                  {r.yearZhi}
                  <span className="ml-2 text-xs font-normal text-ink-light">年柱</span>
                </p>
              </div>
              <div className="hw-c-tile">
                <p className="text-xs text-ink-light">你的日支</p>
                <p className="text-2xl font-black">
                  {r.dayZhi}
                  <span className="ml-2 text-xs font-normal text-ink-light">日柱</span>
                </p>
              </div>
            </div>
            <p className="text-sm text-ink-light mt-3">
              四柱：
              {r.pillars.map((p, i) => (
                <span key={p.key}>
                  {i > 0 && ' · '}
                  {p.label} {p.known && p.ganZhi ? p.ganZhi : '不詳'}
                </span>
              ))}
            </p>
            <p className="text-xs text-ink-light mt-2">
              2027 流年固定為丁未年（2027 立春起至 2028 立春前），不隨系統年份變動。
            </p>
          </div>

          {r.boundary.notices.length > 0 && (
            <div className="hw-alert hw-alert--warn" role="status">
              <i aria-hidden="true">!</i>
              <div>
                <strong>邊界提示：以下項目的判定受影響</strong>
                <ul className="mt-1 space-y-1">
                  {r.boundary.notices.map((n) => <li key={n}>{n}</li>)}
                </ul>
              </div>
            </div>
          )}

          <div className="hw-c-box">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h3 className="hw-c-secTitle mb-0">① 本命桃花（咸池）</h3>
              {r.boundary.yearUncertain && <span className="hw-badge hw-badge--accent">受年界不確定影響</span>}
              {r.boundary.dayUncertain && <span className="hw-badge hw-badge--accent">受日界不確定影響</span>}
            </div>
            <p className="text-sm text-ink-light">{r.taoHua.basisText}</p>
            <p className="text-base font-bold text-ink mt-2">{r.taoHua.text}</p>
            {r.taoHua.hourNote && <p className="text-xs text-ink-light mt-1">{r.taoHua.hourNote}</p>}
            <p className="text-xs text-ink-light mt-2">
              四桃花位為子、午、卯、酉，未不在其中；本命咸池與 2027 流年紅鸞、天喜分開看，不會把本命命中當成流年命中。
            </p>
          </div>

          <div className="hw-c-box">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h3 className="hw-c-secTitle mb-0">② 流年紅鸞、天喜（2027 丁未年）</h3>
              {r.boundary.yearUncertain && <span className="hw-badge hw-badge--accent">受年界不確定影響</span>}
            </div>
            <p className="text-sm text-ink-light">{r.yearStars.basisText}</p>
            <p className="text-base font-bold text-ink mt-2">{r.yearStars.text}</p>
            <p className="text-xs text-ink-light mt-2">
              紅鸞與天喜只按出生年支查，兩顆星不會同時落在未；這是傳統民俗說法，不作生肖排名。
            </p>
          </div>

          <div className="hw-c-box">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h3 className="hw-c-secTitle mb-0">③ 夫妻宮（只看日支）</h3>
              {r.boundary.dayUncertain && <span className="hw-badge hw-badge--accent">受日界不確定影響</span>}
            </div>
            <p className="text-sm text-ink-light">日支：{r.dayZhi}（日柱）</p>
            <p className="text-base font-bold text-ink mt-2">{r.spouse.text}</p>
            <p className="text-xs text-ink-light mt-2">
              夫妻宮只看日柱下面的日支，不是生肖年支。合不保證結婚，沖不判分手；不延伸三合、刑、害、夫妻星、大運或逐月預測。
            </p>
          </div>

          <div className="hw-alert hw-alert--note">
            <strong>一句具體提示：</strong>
            {r.tip}
          </div>

          <div className="hw-c-box">
            <h3 className="hw-c-secTitle">可選方向（依你的狀態挑一個，或直接略過）</h3>
            <p className="text-sm text-ink-light mb-3">
              下面是站內三個相關入口，只做閱讀分流；不選也不會自動跳轉、下單或要求註冊。
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              {DOWNSTREAM.map((d) => (
                <div key={d.dest} className="hw-c-tile flex flex-col">
                  <p className="text-sm font-bold text-ink mb-1">{d.label}</p>
                  <p className="text-sm text-ink-light flex-1">{d.desc}</p>
                  <Link
                    href={d.href}
                    onClick={() => track('taohua_outbound_click', { dest: d.dest, ...(src ? { src } : {}) })}
                    className="hw-c-btnBig mt-3 text-base"
                  >
                    {d.cta}
                  </Link>
                </div>
              ))}
            </div>
          </div>

          <p className="hw-alert hw-alert--note">
            本頁為傳統文化解讀，僅供參考娛樂，不代替個人判斷，也不構成任何決策建議。命盤由規則引擎確定性計算，不含 AI 推斷；不算脫單率，也不排生肖榜。
          </p>
        </section>
      )}
    </div>
  )
}
