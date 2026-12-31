// 2027 桃花工具埋點：事件名、來源代碼與 props 白名單（客戶端與 /api/track 共用）。
// 只允許：落地、提交、成功、失敗、下游入口點擊，以及兩個已登記的來源代碼。
// 生日、地點、四柱、推算結果、感情狀態或自由文字一律不得進入 props。

export const TAOHUA_EVENTS = [
  'taohua_land',
  'taohua_submit',
  'taohua_success',
  'taohua_fail',
  'taohua_outbound_click',
] as const

export type TaohuaEvent = typeof TAOHUA_EVENTS[number]

export const TAOHUA_SOURCES = ['long01', 'post01'] as const
export type TaohuaSource = typeof TAOHUA_SOURCES[number]

export const TAOHUA_DESTS = ['liunian', 'hemun', 'mingshu'] as const
export type TaohuaDest = typeof TAOHUA_DESTS[number]

export const TAOHUA_FAIL_REASONS = ['validation', 'network', 'http', 'server'] as const
export type TaohuaFailReason = typeof TAOHUA_FAIL_REASONS[number]

function inList<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (list as readonly string[]).includes(value)
}

export function isTaohuaEvent(name: string): name is TaohuaEvent {
  return inList(TAOHUA_EVENTS, name)
}

/**
 * 只從已核對的 UTM 組合讀出來源代碼；其他值（含任何生辰參數）一律丟棄。
 * YouTube 長片：utm_source=youtube&utm_campaign=taohua_2027&utm_content=long01
 * Facebook 貼文：utm_source=facebook&utm_campaign=taohua_2027&utm_content=post01
 */
export function taohuaSourceCode(search: string): TaohuaSource | '' {
  let sp: URLSearchParams
  try {
    sp = new URLSearchParams(search || '')
  } catch {
    return ''
  }
  if (sp.get('utm_campaign') !== 'taohua_2027') return ''
  const content = sp.get('utm_content') || ''
  if (content === 'long01' && sp.get('utm_source') === 'youtube') return 'long01'
  if (content === 'post01' && sp.get('utm_source') === 'facebook') return 'post01'
  return ''
}

/** 服務端／客戶端共用的 props 白名單：不在表內的鍵值直接丟棄 */
export function sanitizeTaohuaProps(name: string, raw: unknown): Record<string, string> {
  if (!isTaohuaEvent(name)) return {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const r = raw as Record<string, unknown>
  const out: Record<string, string> = {}
  if (inList(TAOHUA_SOURCES, r.src)) out.src = r.src
  if (name === 'taohua_outbound_click' && inList(TAOHUA_DESTS, r.dest)) out.dest = r.dest
  if (name === 'taohua_fail' && inList(TAOHUA_FAIL_REASONS, r.reason)) out.reason = r.reason
  return out
}

/** 嚴格模式去重：同一個守衛只放行一次（落地曝光用） */
export function createOnceGuard(): () => boolean {
  let fired = false
  return () => {
    if (fired) return false
    fired = true
    return true
  }
}

/** 提交閘門：進行中再次提交直接忽略（防連點與重複觸發），結束後可重試 */
export function createSubmitGate() {
  let busy = false
  return {
    get busy() {
      return busy
    },
    async run<T>(task: () => Promise<T>): Promise<T | undefined> {
      if (busy) return undefined
      busy = true
      try {
        return await task()
      } finally {
        busy = false
      }
    },
  }
}
