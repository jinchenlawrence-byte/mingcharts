// 2027 丁未年桃花查詢 —— 規則判定、表單驗證、送出與狀態（純函式，客戶端可安全匯入）
//
// 口徑：
//   · 查表來自 ./taohuaTables（與排盤引擎 paipan.ts 共用同一份口訣）；
//   · 只用校正後四柱的地支，不掃 shenSha 標籤代替流年計算；
//   · 年支、日支各標來源柱位；未不在四桃花之列；
//   · 流年固定丁未（2027 立春起至 2028 立春前），不跟系統年份變動；
//   · 時辰不詳時，不把假設的時柱（正午）當成命中證據；
//   · 夫妻宮只比日支與未的六合、六沖，不延伸三合、刑、害、夫妻星、大運、逐月預測。

import {
  HONG_LUAN, TIAN_XI, TAO_HUA, SAN_HE_GROUP, ZHI_ORDER, isZhi,
  hongLuanOf, tianXiOf, taoHuaOf,
} from './taohuaTables'
import type { TaohuaFailReason } from './taohuaTrack'

export const TAOHUA_YEAR = 2027
export const TAOHUA_YEAR_GANZHI = '丁未'
export const TAOHUA_YEAR_ZHI = '未'
export const TAOHUA_TAO_HUA_POSITIONS = ['子', '午', '卯', '酉'] as const

export type PillarKey = 'year' | 'month' | 'day' | 'hour'

export const PILLAR_LABEL: Record<PillarKey, string> = {
  year: '年柱', month: '月柱', day: '日柱', hour: '時柱',
}

export interface TaohuaPillarView {
  key: PillarKey
  label: string
  ganZhi: string
  zhi: string | null
  known: boolean
}

export interface TaohuaInput {
  yearZhi: string
  dayZhi: string
  monthZhi?: string | null
  hourZhi?: string | null
  hourKnown: boolean
  yearBoundaryUncertain?: boolean
  dayBoundaryUncertain?: boolean
  pillarGanZhi?: Partial<Record<PillarKey, string>>
}

export interface TaohuaTaoHuaResult {
  yearTarget: string | null
  dayTarget: string | null
  targets: string[]
  hits: Array<{ pillar: PillarKey; label: string; zhi: string }>
  text: string
  hourExcluded: boolean
  hourNote: string
  basisText: string
}

export interface TaohuaYearStarsResult {
  hongLuanPos: string | null
  tianXiPos: string | null
  hongLuanHit: boolean
  tianXiHit: boolean
  hit: 'hongluan' | 'tianxi' | null
  basisText: string
  text: string
}

export interface TaohuaSpouseResult {
  relation: '六合' | '六沖' | 'none'
  shortText: string
  text: string
}

export interface TaohuaBoundary {
  yearUncertain: boolean
  dayUncertain: boolean
  notices: string[]
}

export interface TaohuaEvaluation {
  yearZhi: string
  dayZhi: string
  pillars: TaohuaPillarView[]
  taoHua: TaohuaTaoHuaResult
  yearStars: TaohuaYearStarsResult
  spouse: TaohuaSpouseResult
  tip: string
  boundary: TaohuaBoundary
}

function buildTip(yearStars: TaohuaYearStarsResult, spouse: TaohuaSpouseResult, dayZhi: string): string {
  const h = yearStars.hongLuanHit
  const t = yearStars.tianXiHit
  const rel = spouse.relation
  if (h && rel === '六合') {
    return '年支申紅鸞逢未，日支午又與未六合：兩個訊號都在，今年值得多留意婚戀與相處的變化；兩條線不能加起來當成機率。'
  }
  if (h && rel === '六沖') {
    return '年支申紅鸞逢未，日支丑卻與未六沖：一邊是婚戀喜事的訊號，一邊是相處方式的調整，先分清哪一段關係需要重新談界線。'
  }
  if (h) {
    return `年支申紅鸞逢未，日支${dayZhi}未見六合或六沖：今年先留意婚戀上的新進展，夫妻宮沒有直接對上，不必過度解讀。`
  }
  if (t && rel === '六合') {
    return '年支寅天喜逢未，日支午又與未六合：喜事可能來自家人朋友，也可能落在相處更靠近；靠近的速度要兩個人同意。'
  }
  if (t && rel === '六沖') {
    return '年支寅天喜逢未，日支丑與未六沖：今年可能有值得高興的相聚，同時伴隨相處方式的調整，分開處理兩件事。'
  }
  if (t) {
    return `年支寅天喜逢未，日支${dayZhi}未見六合或六沖：今年可多留意身邊的喜事與相聚，夫妻宮沒有直接對上。`
  }
  if (rel === '六合') {
    return '紅鸞天喜今年未逢未，但日支午與未六合：值得多看一眼的是相處距離與共同生活的安排，不是生肖排名。'
  }
  if (rel === '六沖') {
    return '紅鸞天喜今年未逢未，日支丑與未六沖：今年可先檢查原來那套相處方式，哪一部分已經不合用。'
  }
  return `紅鸞天喜今年未逢未，日支${dayZhi}也未見六合或六沖：這幾個字沒有直接對上，不代表沒有機會，也別把今年從行事曆上劃掉。`
}

/** 核心判定：輸入校正後的地支，輸出三項結果與邊界提示；年支或日支缺值時回傳 null（不當成未命中） */
export function evaluateTaohua2027(input: TaohuaInput): TaohuaEvaluation | null {
  if (!isZhi(input.yearZhi) || !isZhi(input.dayZhi)) return null
  const yearZhi = input.yearZhi
  const dayZhi = input.dayZhi
  const monthZhi = isZhi(input.monthZhi) ? input.monthZhi : null
  const hourUsable = !!input.hourKnown && isZhi(input.hourZhi)
  const hourZhi = hourUsable ? (input.hourZhi as string) : null
  const hourMissing = !!input.hourKnown && !hourUsable
  const pg = input.pillarGanZhi ?? {}

  const pillars: TaohuaPillarView[] = [
    { key: 'year', label: '年柱', ganZhi: pg.year || yearZhi, zhi: yearZhi, known: true },
    { key: 'month', label: '月柱', ganZhi: monthZhi ? (pg.month || monthZhi) : '', zhi: monthZhi, known: !!monthZhi },
    { key: 'day', label: '日柱', ganZhi: pg.day || dayZhi, zhi: dayZhi, known: true },
    { key: 'hour', label: '時柱', ganZhi: hourUsable && hourZhi ? (pg.hour || hourZhi) : '', zhi: hourZhi, known: hourUsable },
  ]

  // ① 本命桃花（咸池）：年支、日支各起一次，只掃已知命柱，列命中柱並去重
  const yearTarget = taoHuaOf(yearZhi)
  const dayTarget = taoHuaOf(dayZhi)
  const targets: string[] = []
  for (const t of [yearTarget, dayTarget]) {
    if (t && !targets.includes(t)) targets.push(t)
  }
  const hits: TaohuaTaoHuaResult['hits'] = []
  const seenPillars = new Set<PillarKey>()
  for (const p of pillars) {
    if (!p.known || !p.zhi) continue
    if (!targets.includes(p.zhi)) continue
    if (seenPillars.has(p.key)) continue
    seenPillars.add(p.key)
    hits.push({ pillar: p.key, label: p.label, zhi: p.zhi })
  }
  const hourExcluded = !hourUsable
  let hourNote = ''
  if (!input.hourKnown) {
    hourNote = `時辰不詳，時柱未列入判斷${targets.length ? `；若時柱帶${targets.join('或')}，本項可能另有命中` : ''}。`
  } else if (hourMissing) {
    hourNote = '時柱資料缺值，未列入判斷；這一項不當成未命中。'
  }
  const taoHuaText = hits.length
    ? `已知命柱命中：${hits.map((h) => `${h.label}（${h.zhi}）`).join('、')}。`
    : '已知命柱未見咸池，這一項不能判定有沒有姻緣'

  const taoHua: TaohuaTaoHuaResult = {
    yearTarget,
    dayTarget,
    targets,
    hits,
    text: taoHuaText,
    hourExcluded,
    hourNote,
    basisText: `以年支${yearZhi}查：桃花在${yearTarget || '無法判定'}；以日支${dayZhi}查：桃花在${dayTarget || '無法判定'}。`,
  }

  // ② 流年紅鸞、天喜：以年支映射比對流年未（2027 丁未）
  const hongLuanPos = hongLuanOf(yearZhi)
  const tianXiPos = tianXiOf(yearZhi)
  const hongLuanHit = hongLuanPos === TAOHUA_YEAR_ZHI
  const tianXiHit = tianXiPos === TAOHUA_YEAR_ZHI
  const hit = hongLuanHit ? 'hongluan' : tianXiHit ? 'tianxi' : null
  const yearStarsText = hongLuanHit
    ? `年支${yearZhi}，紅鸞落在未。2027 正逢未年，傳統上會留意婚戀喜事。`
    : tianXiHit
      ? `年支${yearZhi}，天喜落在未。喜事也可能來自家人或朋友。`
      : '這兩顆星今年未逢未，仍可看下方夫妻宮'
  const yearStars: TaohuaYearStarsResult = {
    hongLuanPos,
    tianXiPos,
    hongLuanHit,
    tianXiHit,
    hit,
    basisText: `2027 丁未年，流年地支為未。以年支${yearZhi}查：紅鸞在${hongLuanPos}、天喜在${tianXiPos}。`,
    text: yearStarsText,
  }

  // ③ 夫妻宮：只比日支與未的六合、六沖
  const relation: TaohuaSpouseResult['relation'] = dayZhi === '午' ? '六合' : dayZhi === '丑' ? '六沖' : 'none'
  const spouse: TaohuaSpouseResult = {
    relation,
    shortText: relation === '六合' ? '午未六合' : relation === '六沖' ? '丑未六沖' : '未見六合或六沖',
    text: relation === '六合'
      ? '日支午與 2027 流年未形成午未六合。合代表生活多了交集；合不保證結婚，也不代表一定往好的方向走。'
      : relation === '六沖'
        ? '日支丑與 2027 流年未形成丑未六沖。沖代表原來那套相處方式可能需要調整；沖不判分手。'
        : `日支${dayZhi}與 2027 流年未：未見六合或六沖。只比較日支與未的六合、六沖，不延伸三合、刑、害，也不作吉凶判斷。`,
  }

  // ④ 邊界不確定：明確列出受影響項目
  const yearUncertain = !!input.yearBoundaryUncertain
  const dayUncertain = input.dayBoundaryUncertain ?? !input.hourKnown
  const notices: string[] = []
  if (yearUncertain) {
    notices.push('出生日在立春前後（2 月 3–5 日），且時辰或分鐘不確定：年柱可能落在立春前或後。受影響項目：本命桃花（年支查法）、流年紅鸞與天喜。')
  }
  if (dayUncertain) {
    notices.push('時辰不詳：日柱以當日正午推算；若實際出生在 23:00–24:00（晚子時），日柱會換到次日。受影響項目：本命桃花（日支查法）、夫妻宮。')
  }
  if (!input.hourKnown) {
    notices.push('時辰不詳：時柱未列入本命桃花判斷；已知命柱未見時，不代表時柱一定沒有。')
  } else if (hourMissing) {
    notices.push('時柱資料缺值：未列入本命桃花判斷，這一項不作未命中解讀。')
  }

  return {
    yearZhi,
    dayZhi,
    pillars,
    taoHua,
    yearStars,
    spouse,
    tip: buildTip(yearStars, spouse, dayZhi),
    boundary: { yearUncertain, dayUncertain, notices },
  }
}

// ───────────────────────── 表單驗證與送出 ─────────────────────────

export interface TaohuaFormValues {
  year: string
  month: string
  day: string
  hour: string
  minute: string
  gender: 1 | 0
  hourUnknown: boolean
}

export interface ParsedTaohuaForm {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  hourKnown: boolean
  minuteKnown: boolean
  gender: 1 | 0
}

export type TaohuaFormCheck =
  | { ok: true; parsed: ParsedTaohuaForm }
  | { ok: false; error: string }

function toIntStrict(raw: string): number | null {
  const s = raw.trim()
  if (!/^\d+$/.test(s)) return null
  return Number(s)
}

function validDate(y: number, m: number, d: number): boolean {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

export function validateTaohuaForm(v: TaohuaFormValues): TaohuaFormCheck {
  const year = toIntStrict(v.year)
  const month = toIntStrict(v.month)
  const day = toIntStrict(v.day)
  if (year === null || month === null || day === null) {
    return { ok: false, error: '請填寫出生年、月、日（西元 1900–2100 年）。' }
  }
  if (!validDate(year, month, day)) {
    return { ok: false, error: '出生日期不存在，請檢查年、月、日。' }
  }
  if (v.gender !== 0 && v.gender !== 1) {
    return { ok: false, error: '請選擇性別。' }
  }
  if (v.hourUnknown) {
    return {
      ok: true,
      parsed: { year, month, day, hour: 12, minute: 0, hourKnown: false, minuteKnown: false, gender: v.gender },
    }
  }
  if (v.hour.trim() === '') {
    return { ok: false, error: '請填寫出生時辰（0–23 時），或勾選「時辰不詳」。' }
  }
  const hour = toIntStrict(v.hour)
  if (hour === null || hour < 0 || hour > 23) {
    return { ok: false, error: '出生時辰請填 0–23 的整數。' }
  }
  let minute = 0
  const minuteKnown = v.minute.trim() !== ''
  if (minuteKnown) {
    const m = toIntStrict(v.minute)
    if (m === null || m < 0 || m > 59) {
      return { ok: false, error: '出生分鐘請填 0–59 的整數。' }
    }
    minute = m
  }
  return {
    ok: true,
    parsed: { year, month, day, hour, minute, hourKnown: true, minuteKnown, gender: v.gender },
  }
}

export type TaohuaBirthPlaceLike =
  | { mode: 'none' }
  | { mode: 'city'; cityId: string }
  | { mode: 'zone'; zone: string; lng?: number }

export function buildTaohuaPayload(
  parsed: ParsedTaohuaForm,
  birth: TaohuaBirthPlaceLike,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    year: parsed.year,
    month: parsed.month,
    day: parsed.day,
    hour: parsed.hour,
    minute: parsed.minute,
    gender: parsed.gender,
    locale: 'zh-Hant',
  }
  if (birth.mode === 'city') payload.birthCityId = birth.cityId
  if (birth.mode === 'zone') {
    payload.birthZone = birth.zone
    if (birth.lng !== undefined) payload.birthLng = birth.lng
  }
  return payload
}

export interface TaohuaPillarLike {
  zhi?: string
  ganZhi?: string
}

export interface TaohuaChartLike {
  pillars?: Partial<Record<PillarKey, TaohuaPillarLike>> | null
  timezoneOffsetApplied?: number | null
}

export function adjustedSolarDate(
  form: { year: number; month: number; day: number; hour?: number | null; minute?: number | null; hourKnown?: boolean },
  offsetMin: number,
): { year: number; month: number; day: number; hour: number; minute: number } {
  const unknown = form.hourKnown === false
  const hour = unknown ? 12 : (form.hour ?? 0)
  const minute = unknown ? 0 : (form.minute ?? 0)
  const utc = Date.UTC(form.year, form.month - 1, form.day, hour, minute)
  const offset = Number.isFinite(offsetMin) ? offsetMin : 0
  const a = new Date(utc + offset * 60000)
  return {
    year: a.getUTCFullYear(),
    month: a.getUTCMonth() + 1,
    day: a.getUTCDate(),
    hour: a.getUTCHours(),
    minute: a.getUTCMinutes(),
  }
}

/** 立春落在 2 月 3–5 日，日期落在這三天即屬年界敏感 */
export function isNearLiChun(month: number, day: number): boolean {
  return month === 2 && day >= 3 && day <= 5
}

/**
 * 把 /api/paipan 的四柱回應轉成判定輸入。
 * 年支或日支缺值時回傳 null（由呼叫端顯示無法判定，不默認為未命中）。
 */
export function taohuaInputFromChart(
  chart: TaohuaChartLike | null | undefined,
  form: ParsedTaohuaForm,
): TaohuaInput | null {
  const yearZhi = chart?.pillars?.year?.zhi
  const dayZhi = chart?.pillars?.day?.zhi
  if (!isZhi(yearZhi) || !isZhi(dayZhi)) return null
  const monthZhi = chart?.pillars?.month?.zhi
  const hourZhi = chart?.pillars?.hour?.zhi
  const adj = adjustedSolarDate(form, chart?.timezoneOffsetApplied ?? 0)
  const near = isNearLiChun(adj.month, adj.day)
  const yearBoundaryUncertain = near && (!form.hourKnown || !form.minuteKnown)
  return {
    yearZhi,
    dayZhi,
    monthZhi: isZhi(monthZhi) ? monthZhi : null,
    hourZhi: form.hourKnown && isZhi(hourZhi) ? hourZhi : null,
    hourKnown: form.hourKnown,
    yearBoundaryUncertain,
    dayBoundaryUncertain: !form.hourKnown,
    pillarGanZhi: {
      year: chart?.pillars?.year?.ganZhi,
      month: chart?.pillars?.month?.ganZhi,
      day: chart?.pillars?.day?.ganZhi,
      hour: form.hourKnown ? chart?.pillars?.hour?.ganZhi : undefined,
    },
  }
}

/** 把 /api/paipan 的簡體錯誤訊息轉成繁體，避免繁體頁露出簡體字 */
export function taohuaApiError(raw?: string | null): string {
  const s = typeof raw === 'string' ? raw : ''
  if (s.includes('未找到所选城市')) return '找不到所選城市，請重新選擇出生地。'
  if (s.includes('时区不合法')) return '出生地時區格式有誤，請重新選擇出生地，或改為不填。'
  if (s.includes('经度不合法')) return '出生地經度格式有誤，請重新選擇出生地。'
  if (s.includes('日期不合法')) return '出生日期格式有誤，請檢查年、月、日。'
  if (s.includes('时间不合法')) return '出生時間格式有誤，請檢查時、分。'
  return '排盤失敗，請檢查生辰資料後再試一次。'
}

export type TaohuaSubmitOutcome =
  | { ok: true; chart: TaohuaChartLike }
  | { ok: false; reason: TaohuaFailReason; message: string }

/** 呼叫既有 POST /api/paipan；失敗回傳可區分的 reason 與繁體訊息，供重試 */
export async function submitTaohuaPaipan(
  fetcher: typeof fetch,
  payload: Record<string, unknown>,
): Promise<TaohuaSubmitOutcome> {
  let res: Response
  try {
    res = await fetcher('/api/paipan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  } catch {
    return { ok: false, reason: 'network', message: '網路連線異常，請檢查網路後再試一次。' }
  }
  let json: { success?: boolean; data?: TaohuaChartLike; error?: string } | null = null
  try {
    json = await res.json()
  } catch {
    json = null
  }
  if (!res.ok) {
    if (res.status >= 500) {
      return { ok: false, reason: 'server', message: '排盤服務暫時無法使用，請稍後再試一次。' }
    }
    return { ok: false, reason: 'http', message: taohuaApiError(json?.error) }
  }
  if (!json?.success || !json.data) {
    return { ok: false, reason: 'server', message: '排盤服務回傳異常，請稍後再試一次。' }
  }
  return { ok: true, chart: json.data }
}

// ───────────────────────── 結果區狀態（可單測） ─────────────────────────

export interface TaohuaUiState {
  result: TaohuaEvaluation | null
  error: string
  loading: boolean
  lastFailReason: TaohuaFailReason | null
}

export const initialTaohuaUiState: TaohuaUiState = {
  result: null,
  error: '',
  loading: false,
  lastFailReason: null,
}

export type TaohuaUiAction =
  | { type: 'edit' }
  | { type: 'submit_start' }
  | { type: 'submit_success'; result: TaohuaEvaluation }
  | { type: 'submit_fail'; message: string; reason: TaohuaFailReason }

export function taohuaUiReducer(state: TaohuaUiState, action: TaohuaUiAction): TaohuaUiState {
  switch (action.type) {
    case 'edit':
      // 重新輸入即清掉舊結果與舊錯誤，避免新舊資料同屏
      return { ...state, result: null, error: '', lastFailReason: null }
    case 'submit_start':
      return { ...state, loading: true, error: '', result: null, lastFailReason: null }
    case 'submit_success':
      return { ...state, loading: false, error: '', result: action.result, lastFailReason: null }
    case 'submit_fail':
      return { ...state, loading: false, error: action.message, result: null, lastFailReason: action.reason }
    default:
      return state
  }
}

// 供測試與頁面靜態查法表使用
export const TAOHUA_TABLE = {
  groups: ['申子辰', '寅午戌', '巳酉丑', '亥卯未'] as const,
  taoHua: TAO_HUA,
  hongLuan: HONG_LUAN,
  tianXi: TIAN_XI,
  sanHeGroup: SAN_HE_GROUP,
  branches: ZHI_ORDER,
}
