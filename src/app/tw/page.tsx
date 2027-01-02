'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { BirthDateFields, BirthTimeFields, validBirthDate } from '@/components/BirthDateFields'
import { recastPlace, rememberRecast } from '@/lib/freeChartRecast'
import FreeChartPlace from '@/components/FreeChartPlace'
import type { BirthPlaceValue } from '@/components/BirthPlacePicker'
import { SHENGXIAO } from '@/lib/shengxiaoData'
import Shengxiao2027Links from '@/components/shengxiao/Shengxiao2027Links'
import { toHant } from '@/lib/hant'
import { categoriesWithCount, pickBySlug } from '@/lib/relatedArticles'
import { ExampleChart, TrustBar, FatebookSample, MoreQueries, FeatureBento } from '@/components/home/HomeSections'

// 繁體首頁：與簡體首頁 / 同構、同功能（排盤表單 → 命盤結果），文案原生繁體。
// ★ 內鏈：12 屬相 + 文章庫，保證繁中頁面不是孤島。
const H = (s: string) => toHant(s)

const FEATURED_ARTICLES = [
  'shenme-shi-bazi',
  'shishang-ge',
  'shenwang-shenruo-zenme-panduan',
  'liunian-zenme-kan',
] as const

const FAQS = [
  {
    q: '我的生辰資料安全嗎？',
    a: '只用於計算。生辰資訊全程加密傳輸，僅用於生成你的命盤與報告，不對外公開、不作他用。',
  },
  {
    q: '免費排盤和付費報告差在哪？',
    a: '排盤與基礎解讀永久免費。付費報告（命書、年運、合婚、紫微）在此之上做萬字級深度解讀：格局、調候、用神、大運逐項展開，並逐條註明所引經典出處。',
  },
  {
    q: '報告是怎麼生成的？準確嗎？',
    a: '排盤部分按傳統曆法規則精確計算（含真太陽時校正）；解讀部分是傳統文化視角下的人機結合分析，僅供參考娛樂，不構成醫療、投資或其他專業建議。',
  },
  {
    q: '支援什麼付款方式？',
    a: '目前支援國際信用卡，也支援 Apple Pay 與 Google Pay 安全收款。',
  },
]

export default function HantHome() {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [placeMissing, setPlaceMissing] = useState(false)
  const [birth, setBirth] = useState<BirthPlaceValue>({ mode: 'none' })
  const [formData, setFormData] = useState({
    year: '2000',
    month: '1',
    day: '1',
    hour: '',
    minute: '0',
    gender: 1 as 1 | 0,
  })
  const categories = categoriesWithCount()
  // /chart 的「補充時辰後重排」帶回年月日與性別：掛載後再讀 query，避免靜態頁水合不一致。
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search)
    const y = parseInt(sp.get('y') ?? ''), m = parseInt(sp.get('m') ?? ''), d = parseInt(sp.get('d') ?? ''), g = parseInt(sp.get('g') ?? '')
    if (validBirthDate(y, m, d)) {
      const restored = recastPlace('zh-Hant', y, m, d, g)
      setBirth(restored ?? { mode: 'none' })
      setPlaceMissing(restored === null)
      setFormData((p) => ({
        ...p,
        year: String(y),
        month: String(m),
        day: String(d),
        ...(g === 0 || g === 1 ? { gender: g as 1 | 0 } : {}),
      }))
    }
  }, [])
  const featured = pickBySlug([...FEATURED_ARTICLES])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/paipan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          year: parseInt(formData.year),
          month: parseInt(formData.month),
          day: parseInt(formData.day),
          hour: formData.hour === '' ? 12 : Number(formData.hour),
          minute: formData.hour === '' ? 0 : Number(formData.minute),
          locale: 'zh-Hant',
          ...(birth.mode === 'city'
            ? { birthCityId: birth.cityId }
            : birth.mode === 'zone'
              ? { birthZone: birth.zone, birthLng: birth.lng }
              : {}),
        }),
      })
      const data = await res.json()
      if (data.success) {
        const result = formData.hour === '' ? { ...data.data, hourUnknown: true } : data.data
        localStorage.setItem('currentChart', JSON.stringify(result))
        rememberRecast(result, 'zh-Hant', birth)
        router.push('/tw/chart')
      } else {
        setError(data.error || H('排盤失敗'))
      }
    } catch {
      setError(H('網路錯誤，請稍後再試'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="hw-wrap hw-c-pg hw-home-pg">
      {/* 開放式 Hero：左表單 + 右交互示例盤（與簡體 `/` 同一版式節奏） */}
      <div className="hw-hero" id="chart" data-section="hero">
        <div>
          <h1 className="hw-h1">{H('你的八字，一眼就看懂')}</h1>
          <p className="hw-lede">
            {H('免費生成四柱命盤，十神、藏干、起運一次看全。想再深一步，萬字命書引經據典，也說人話。')}
          </p>

          <form id="free-chart" className="hw-form scroll-mt-24" onSubmit={handleSubmit} autoComplete="off">
            <BirthDateFields ids={['y', 'm', 'd']} locale="zh-Hant" value={formData} onChange={v => setFormData({ ...formData, ...v })} />
            <BirthTimeFields locale="zh-Hant" value={formData} onChange={v => setFormData({ ...formData, ...v })} />
            <div className="hw-seg" role="radiogroup" aria-label={H('性別')}>
              <label className="hw-segLabel">
                <input type="radio" name="g" checked={formData.gender === 1}
                  onChange={() => setFormData({ ...formData, gender: 1 })} />
                <span>{H('男')}</span>
              </label>
              <label className="hw-segLabel">
                <input type="radio" name="g" checked={formData.gender === 0}
                  onChange={() => setFormData({ ...formData, gender: 0 })} />
                <span>{H('女')}</span>
              </label>
            </div>
            {placeMissing && <p role="status" className="mt-2 text-sm text-ink-light">出生地未能恢復。請重新選擇出生地，以便按當地時間校正。</p>}
            <FreeChartPlace locale="zh-Hant" value={birth} onChange={v => { setBirth(v); setPlaceMissing(false) }} />
            <button type="submit" disabled={loading}
              className="mt-4 w-full rounded-full bg-hw-water py-4 text-lg font-bold text-white transition hover:brightness-110 disabled:opacity-60">
              {loading ? H('排盤中...') : H('開始排盤')}
            </button>
            {error && <p role="alert" className="mt-2 text-center text-sm text-danger-ink">{error}</p>}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm">
              <Link href="/tw/daily" className="text-hw-water-ink underline underline-offset-2 hover:opacity-80">
                {H('今日日運（免費看）')}
              </Link>
              <span className="text-ink-light" aria-hidden="true">·</span>
              <Link href="/tw/shensha/check" className="text-hw-water-ink underline underline-offset-2 hover:opacity-80">
                {H('免費查你的神煞')}
              </Link>
            </div>
            <p className="hw-alert hw-alert--note">
              {H('排盤結果僅供參考娛樂。找不到城市？展開「選擇出生地」，在「其它」欄手動填寫時區。')}
            </p>
          </form>

          <div className="flex flex-wrap gap-3 mt-4">
            <Link href="/tw/liunian/2027" className="hw-c-btnBig">{H('2027 丁未年運勢 →')}</Link>
            <Link href="/tw/liunian/2028" className="hw-c-btnBig">{H('2028 戊申年運勢 →')}</Link>
            <Link href="/tw/shengxiao" className="hw-c-back self-center">{H('先看生肖 →')}</Link>
          </div>
        </div>

        {/* 第二批补齐（以简体为基准）：hero 交互示例盘 —— 繁体此前只有表单，没有可点的示例四柱 */}
        <ExampleChart locale="zh-Hant" />
      </div>

      {/* 第二批补齐：信任条（排盘免费/真太阳时/数据加密/仅供参考） */}
      <TrustBar locale="zh-Hant" />

      <FeatureBento locale="zh-Hant" />

      <section className="hw-section">
        <h2 className="hw-h2">{H('十二生肖 · 性格與配對')}</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {SHENGXIAO.map((sx) => (
            <Link
              key={sx.slug}
              href={`/tw/shengxiao/${sx.slug}`}
              className="border border-gold/20 rounded-lg p-3 hover:bg-gold/5 transition"
            >
              <div className="font-bold text-ink">{H('屬')}{H(sx.name)}</div>
              <div className="text-xs text-ink-light mt-1">
                {H('地支')}{sx.zhi} · {H('五行屬')}{sx.wuxing}
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 2027 生肖頁內鏈（年底「來年運勢」窗口） */}
      <Shengxiao2027Links locale="zh-Hant" />

      <section className="hw-section">
        <h2 className="hw-h2">{H('命理知識')}（{categories.length} {H('個分類')}）</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
          {categories.map((c) => (
            <Link
              key={c.slug}
              href={`/tw/article/${c.slug}`}
              className="border border-gold/20 rounded p-2 text-center text-sm hover:bg-gold/5 transition"
            >
              <div className="font-semibold text-ink">{H(c.name)}</div>
              <div className="text-xs text-ink-light">{c.count} {H('篇')}</div>
            </Link>
          ))}
        </div>
        <ul className="space-y-1.5 text-sm">
          {featured.map((a) => (
            <li key={a.slug}>
              <Link href={`/tw/article/${a.slug}`} className="hw-c-link">
                • {H(a.title)}
              </Link>
            </li>
          ))}
        </ul>
        <p className="text-xs text-ink-light mt-3">
          <Link href="/tw/article" className="hw-c-link">{H('查看全部命理知識 →')}</Link>
        </p>
      </section>

      {/* 第二批补齐：命书样例节选（简体有、繁体此前缺失） */}
      <FatebookSample locale="zh-Hant" />

      {/* 第二批补齐：更多命理查询入口（只放繁体树真实存在的页面） */}
      <MoreQueries locale="zh-Hant" />

      <section className="hw-section">
        <h2 className="hw-h2">{H('為什麼生肖只是「年支」')}</h2>
        <p className="hw-c-body">
          {H('相同生肖的人命運千差萬別，因為完整八字包含年、月、日、時四柱：年柱看祖上與少年，月柱看父母與事業環境，日柱看自身與配偶，時柱看子女與晚年。生肖只取年支一個地支，占八個字裡的一個字。')}
        </p>
      </section>

      <section className="hw-section" data-section="faq">
        <h2 className="hw-h2">{H('常見疑問')}</h2>
        <div className="space-y-3">
          {FAQS.map((f) => (
            <details key={f.q} className="border-b border-gold/10 pb-2">
              <summary className="font-semibold text-ink cursor-pointer">{f.q}</summary>
              <p className="mt-2 text-sm text-ink-light leading-relaxed">{f.a}</p>
            </details>
          ))}
        </div>
        <p className="text-xs text-ink-light mt-3">
          <Link href="/tw/terms" className="hw-c-link">{H('服務條款')}</Link>
          <span className="mx-2">·</span>
          <Link href="/tw/privacy" className="hw-c-link">{H('隱私政策')}</Link>
        </p>
      </section>
    </div>
  )
}
