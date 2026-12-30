'use client'

import { chartInput } from '@/lib/chartAnnual'
import { zonedNow } from '@/lib/liunianFree'
import { pathForLang, type SiteLang } from '@/lib/lang'
import { formatPriceUSD, SKUS } from '@/lib/pricing'
import { paywallClick, usePaywallView } from './paywallTrack'
import Link from 'next/link'

export default function ChartAnnual({ chart, locale }: { chart: { input: object; hourUnknown?: boolean }; locale: SiteLang }) {
  const input = chartInput(chart, locale, zonedNow(null).year)
  return input ? <Offer year={input.year} locale={locale} /> : null
}

function Offer({ year, locale }: { year: number; locale: SiteLang }) {
  const ref = usePaywallView<HTMLAnchorElement>('annual_report', locale, 'annual_report', 'chart_annual')
  const price = formatPriceUSD(SKUS.annual_report.priceUSD)
  const en = locale === 'en'
  const tw = locale === 'zh-Hant'
  return (
    <aside className="hw-c-box my-5 text-center">
      <h2 className="hw-c-secTitle">{en ? 'Your personal outlook for ' + year : year + (tw ? ' 年，你的工作與人際關係有哪些變化？' : ' 年，你的工作与人际关系有哪些变化？')}</h2>
      <p className="mb-3">{en ? 'Review your birth details to see how the year relates to your chart.' : tw ? '從生肖走到個人命盤，核對出生資料後，看看這一年對你的意義。' : '结合你的个人命盘，核对出生资料后，看看这一年对你的意义。'}</p>
      <Link ref={ref} prefetch={false} className="hw-c-btnBig inline-block" href={pathForLang('/liunian', locale) + '?year=' + year + '&fromChart=1#annual-details'}
        onClick={() => paywallClick('annual_report', locale, 'annual_report', 'chart_annual')}>
        {en ? 'Preview my ' + year + ' report for free' : (tw ? '免費試讀我的 ' : '免费试读我的 ') + year + (tw ? ' 年運' : ' 年运')}
      </Link>
      <p className="hw-note mt-2">{en ? 'Optional full reports for three years · ' + price : (tw ? '試讀後再決定是否解鎖 · 三年完整版 ' : '试读后再决定是否解锁 · 三年完整版 ') + price}</p>
    </aside>
  )
}
