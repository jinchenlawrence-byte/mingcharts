'use client'

import { useState } from 'react'
import BirthPlacePicker, { type BirthPlaceValue } from './BirthPlacePicker'
import { localize } from '@/lib/hant'
import type { SiteLang } from '@/lib/lang'

const copy = {
  'zh-Hans': ['选择出生地（可选）', '收起出生地选项', '清除出生地'],
  'zh-Hant': ['選擇出生地（可選）', '收起出生地選項', '清除出生地'],
  en: ['Choose a birthplace (optional)', 'Close birthplace options', 'Clear birthplace'],
}

export default function FreeChartPlace({ value, onChange, locale, onOpen }: {
  value: BirthPlaceValue
  onChange: (value: BirthPlaceValue) => void
  locale: SiteLang
  onOpen?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [choose, close, clear] = copy[locale]
  const zonePlaceholder = locale === 'en' ? 'Other · Time zone'
    : locale === 'zh-Hant' ? '其它時區（如 UTC）' : '其它时区（如 UTC）'
  const name = value.mode === 'city' ? localize(value.name || value.cityId, locale)
    : value.mode === 'zone' ? value.zone : choose
  return (
    <div className="hw-free-place mt-2">
      <div className="flex items-center gap-2">
        <button type="button" className="hw-sel flex min-h-11 min-w-0 items-center justify-between gap-2" aria-expanded={open}
          onClick={() => { if (!open) onOpen?.(); setOpen(!open) }}>
          <span className="min-w-0 text-left [overflow-wrap:anywhere] sm:truncate">{open ? close : name}</span>
          <span aria-hidden="true">{open ? '−' : '+'}</span>
        </button>
        {value.mode !== 'none' && (
          <button type="button" className="min-h-11 min-w-11" aria-label={clear} title={clear}
            onClick={() => { onChange({ mode: 'none' }); setOpen(false) }}>✕</button>
        )}
      </div>
      {open && (
        <div className="mt-3">
          <BirthPlacePicker value={value} locale={locale} zonePlaceholder={zonePlaceholder} onChange={v => {
            onChange(v)
            if (v.mode === 'city') setOpen(false)
          }} />
        </div>
      )}
    </div>
  )
}
