'use client'

import type { SiteLang } from '@/lib/lang'
import Link from 'next/link'
import { paywallClick, usePaywallView } from '@/components/paywallTrack'

export default function AnnualReportLink({ href, position, children, year, locale }: {
  locale: SiteLang
  year: 2027 | 2028
  href: string
  position: 'top' | 'bottom'
  children: string
}) {
  const slot = `shengxiao_${year}_${position}` as const
  const ref = usePaywallView<HTMLAnchorElement>('annual_report', locale, 'annual_report', slot)
  return (
    <Link ref={ref} href={href} prefetch={false} className="hw-c-link inline-block py-2"
      onClick={() => paywallClick('annual_report', locale, 'annual_report', slot)}>
      {children}
    </Link>
  )
}
