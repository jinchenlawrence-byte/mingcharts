'use client'

import { useEffect, useState } from 'react'
import type { SiteLang } from '@/lib/lang'

type DateFields = { year: string; month: string; day: string }
type TimeFields = { hour: string; minute: string }

const labels = {
  'zh-Hans': ['年', '月', '日', '时（24 小时制）', '分', '不确定', '时辰不确定时，先按中午 12:00 排盘。日柱和时柱可能有变化。'],
  'zh-Hant': ['年', '月', '日', '時（24 小時制）', '分', '不確定', '時辰不確定時，先按中午 12:00 排盤。日柱和時柱可能有變化。'],
  en: ['Year', 'Month', 'Day', 'Hour (24h)', 'Minute', 'Not sure', 'If the time is unknown, we use noon. The day and hour pillars may change.'],
}

function days(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function validBirthDate(y: number, m: number, d: number) {
  return y >= 1920 && y <= new Date().getFullYear() && m >= 1 && m <= 12 && d >= 1 && d <= days(y, m)
}

function options(first: number, last: number) {
  return Array.from({ length: last - first + 1 }, (_, i) => (
    <option key={i} value={first + i}>{first + i}</option>
  ))
}

export function BirthDateFields({ value, onChange, locale, ids }: {
  value: DateFields
  onChange: (value: DateFields) => void
  locale: SiteLang
  ids: [string, string, string]
}) {
  const [lastYear, setLastYear] = useState(2027)
  useEffect(() => { setLastYear(new Date().getFullYear()) }, [])
  const { year, month, day } = value
  function change(key: keyof DateFields, v: string) {
    const next = { year, month, day, [key]: v }
    // Never silently substitute another birthday when switching months or years.
    if (next.month && Number(next.day) > days(Number(next.year), Number(next.month))) next.day = ''
    onChange(next)
  }
  const limits = [lastYear, 12, month ? days(Number(year), Number(month)) : 31]
  return (
    <div className="hw-birth-date grid grid-cols-3 gap-2">
      {(['year', 'month', 'day'] as const).map((key, i) => (
        <div key={key} className="min-w-0">
          <label className="hw-f" htmlFor={ids[i]}>{labels[locale][i]}</label>
          <select required id={ids[i]} className="hw-sel min-h-11" value={value[key]} onChange={e => change(key, e.target.value)}>
            {i > 0 && <option value="">--</option>}
            {options(i === 0 ? 1920 : 1, limits[i])}
          </select>
        </div>
      ))}
    </div>
  )
}

export function BirthTimeFields({ value, onChange, locale }: {
  value: TimeFields
  onChange: (value: TimeFields) => void
  locale: SiteLang
}) {
  const [, , , hourLabel, minuteLabel, unknown, hint] = labels[locale]
  const [h, mi] = locale === 'en' ? ['en-hour', 'en-minute'] : ['h', 'mi']
  return (
    <div className="my-3">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="hw-f" htmlFor={h}>{hourLabel}</label>
          <select id={h} className="hw-sel min-h-11" value={value.hour} onChange={e => onChange({ hour: e.target.value, minute: e.target.value ? value.minute : '0' })}>
            <option value="">{unknown}</option>
            {options(0, 23)}
          </select>
        </div>
        <div>
          <label className="hw-f" htmlFor={mi}>{minuteLabel}</label>
          <select id={mi} className="hw-sel min-h-11 disabled:opacity-60" disabled={!value.hour} value={value.hour ? value.minute : ''} onChange={e => onChange({ hour: value.hour, minute: e.target.value })}>
            {!value.hour && <option value="">—</option>}
            {options(0, 59)}
          </select>
        </div>
      </div>
      {!value.hour && <p className="mt-2 text-sm text-ink-light" role="status">{hint}</p>}
    </div>
  )
}
