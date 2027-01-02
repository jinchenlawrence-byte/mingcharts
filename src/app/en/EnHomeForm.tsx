'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { BirthDateFields, BirthTimeFields, validBirthDate } from '@/components/BirthDateFields'
import { recastPlace, rememberRecast } from '@/lib/freeChartRecast'
import FreeChartPlace from '@/components/FreeChartPlace'
import type { BirthPlaceValue } from '@/components/BirthPlacePicker'

export default function EnHomeForm() {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [placeMissing, setPlaceMissing] = useState(false)
  const [birth, setBirth] = useState<BirthPlaceValue>({ mode: 'none' })
  const [form, setForm] = useState({ year: '2000', month: '1', day: '1', hour: '', minute: '0', gender: 1 as 1 | 0 })

  // The chart page's "Add the hour and recast" link returns here with y/m/d/g:
  // read them after mount so the prerendered HTML and the first client frame still match.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search)
    const y = parseInt(sp.get('y') ?? ''), m = parseInt(sp.get('m') ?? ''), d = parseInt(sp.get('d') ?? ''), g = parseInt(sp.get('g') ?? '')
    if (validBirthDate(y, m, d)) {
      const restored = recastPlace('en', y, m, d, g)
      setBirth(restored ?? { mode: 'none' })
      setPlaceMissing(restored === null)
      setForm((p) => ({
        ...p,
        year: String(y),
        month: String(m),
        day: String(d),
        ...(g === 0 || g === 1 ? { gender: g as 1 | 0 } : {}),
      }))
    }
  }, [])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true); setError('')
    try {
      const res = await fetch('/api/paipan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          year: parseInt(form.year), month: parseInt(form.month), day: parseInt(form.day),
          hour: form.hour === '' ? 12 : Number(form.hour), minute: form.hour === '' ? 0 : Number(form.minute),
          locale: 'en',
          ...(birth.mode === 'city'
            ? { birthCityId: birth.cityId }
            : birth.mode === 'zone'
              ? { birthZone: birth.zone, birthLng: birth.lng }
              : {}),
        }),
      })
      const data = await res.json()
      if (data.success) {
        const result = form.hour === '' ? { ...data.data, hourUnknown: true } : data.data
        localStorage.setItem('currentChart', JSON.stringify(result))
        rememberRecast(result, 'en', birth)
        router.push('/en/chart')
      } else {
        setError(data.error || 'Chart failed')
      }
    } catch {
      setError('Network error, please retry')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={submit} className="hw-form" autoComplete="off">
      <BirthDateFields ids={['en-year', 'en-month', 'en-day']} locale="en" value={form} onChange={v => setForm({ ...form, ...v })} />
      <BirthTimeFields locale="en" value={form} onChange={v => setForm({ ...form, ...v })} />
      <div className="hw-seg mt-3" role="radiogroup" aria-label="Gender">
        <label className="hw-segLabel"><input type="radio" checked={form.gender === 1} onChange={() => setForm({ ...form, gender: 1 })} /><span>Male</span></label>
        <label className="hw-segLabel"><input type="radio" checked={form.gender === 0} onChange={() => setForm({ ...form, gender: 0 })} /><span>Female</span></label>
      </div>
      <div className="mt-3">
        {placeMissing && <p role="status" className="mt-2 text-sm text-ink-light">Please select your birthplace again to restore the local time correction.</p>}
        <FreeChartPlace locale="en" value={birth} onChange={v => { setBirth(v); setPlaceMissing(false) }} />
      </div>
      <button type="submit" disabled={loading} className="mt-4 w-full rounded-full bg-hw-water py-4 text-lg font-bold text-white transition hover:brightness-110 disabled:opacity-60">
        {loading ? 'Casting…' : 'Cast my Bazi chart'}
      </button>
      {error && <p role="alert" className="mt-2 text-center text-sm text-danger-ink">{error}</p>}
      <p className="hw-alert hw-alert--note">Add a birthplace for True Solar Time. If your city is missing, open the birthplace options and enter a time zone under Other.</p>
    </form>
  )
}
