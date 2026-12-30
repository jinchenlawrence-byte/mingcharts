import type { BirthPlaceValue } from '@/components/BirthPlacePicker'
import type { SiteLang } from './lang'

type Input = { formData: Record<'year' | 'month' | 'day' | 'hour' | 'minute', string> & { gender: 0 | 1 }; birth: BirthPlaceValue } & { year: number; locale: SiteLang }
type Chart = { input: object; hourUnknown?: boolean }

function chartKey(chart: Chart) {
  const input = chart.input as Record<string, unknown>
  return JSON.stringify(['year', 'month', 'day', 'hour', 'minute', 'gender', 'birthZone', 'birthLng', 'timezoneOffset']
    .map(field => input[field]).concat(!!chart.hourUnknown))
}

const key = 'mc:chart-to-annual:v1'
const ttl = 15 * 60 * 1000

export function rememberChart(input: Input, chart: Chart) {
  try {
    const match = chartKey(chart)
    sessionStorage.setItem(key, JSON.stringify({ ...input, match, expires: Date.now() + ttl }))
  } catch { return undefined }
}

export function chartInput(chart: Chart, locale: SiteLang, current: number): Input | null {
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return null
    const v = JSON.parse(raw)
    const left = v.expires - Date.now()
    if (!(left > 0 && left <= ttl)) { sessionStorage.removeItem(key); return null }
    if (!v.match || v.match !== chartKey(chart) || v.locale !== locale ||
        !Number.isInteger(v.year) || v.year < current || v.year > current + 2 ||
        !v.formData || !['none', 'city', 'zone'].includes(v.birth?.mode)) return null
    return { year: v.year, locale, formData: v.formData, birth: v.birth }
  } catch { return null }
}

export function linkedInput(params: URLSearchParams, locale: SiteLang, current: number) {
  try {
    if (params.getAll('fromChart').join() !== '1' || params.has('resume') || params.has('annualForm')) return null
    const input = chartInput(JSON.parse(localStorage.getItem('currentChart') || 'null'), locale, current)
    return input && String(input.year) === params.getAll('year').join() ? input : null
  } catch { return null }
}
