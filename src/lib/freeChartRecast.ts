import type { BirthPlaceValue } from '@/components/BirthPlacePicker'
import type { SiteLang } from '@/lib/lang'

const key = 'mc:free-chart-recast:v1'
const lifetime = 15 * 60 * 1000

type Chart = {
  input: { year: number; month: number; day: number; gender: number }
  hourUnknown?: boolean
  trueSolar?: { zone: string; lng: number } | null
}

// Independent of annual-report navigation. Only keep the most recent estimated chart.
function signature(chart: Chart) {
  return JSON.stringify([chart.input, chart.trueSolar?.zone, chart.trueSolar?.lng])
}

export function rememberRecast(chart: Chart, locale: SiteLang, birth: BirthPlaceValue) {
  try {
    sessionStorage.removeItem(key)
    if (chart.hourUnknown && birth.mode !== 'none') {
      sessionStorage.setItem(key, JSON.stringify({
        locale, birth, match: signature(chart), expires: Date.now() + lifetime,
      }))
    }
  } catch { /* Recasting still works when session storage is unavailable. */ }
}

export function recastPlace(locale: SiteLang, y: number, m: number, d: number, gender: number): BirthPlaceValue | null {
  const none = { mode: 'none' } as const
  try {
    const chart: Chart | null = JSON.parse(localStorage.getItem('currentChart') || 'null')
    if (!chart?.hourUnknown || !chart.trueSolar) return none
    const input = chart.input
    if (input.year !== y || input.month !== m || input.day !== d || input.gender !== gender) return none
    const saved = JSON.parse(sessionStorage.getItem(key) || 'null')
    const left = saved?.expires - Date.now()
    if (!(left > 0 && left <= lifetime)) {
      sessionStorage.removeItem(key)
      return null
    }
    if (saved.locale !== locale || saved.match !== signature(chart)) return null
    if (saved.birth?.mode === 'city' && saved.birth.cityId) return saved.birth
    if (saved.birth?.mode === 'zone' && saved.birth.zone) return saved.birth
  } catch { /* A missing selection needs an explicit reminder. */ }
  return null
}
