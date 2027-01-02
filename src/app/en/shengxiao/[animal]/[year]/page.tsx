import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { SHENGXIAO, getShengXiao, LIUNIAN_YEARS } from '@/lib/shengxiaoData'
import { getShengXiaoEn } from '@/lib/shengxiaoEn'
import { getLiunianEn } from '@/lib/shengxiaoYearEn'
import { triAlternates } from '@/lib/lang'
import { ShengXiaoYearView } from '@/components/shengxiao/ShengXiaoYearView'

// English year page (/en/shengxiao/<sign>/<year>): 12 signs × 2024–2031 = 96 pages.
// Shares components/shengxiao/ShengXiaoYearView with zh/tw; English copy comes from
// lib/shengxiaoYearEn (no Chinese fields from getLiunian are rendered here).

export function generateStaticParams() {
  return SHENGXIAO.flatMap((sx) =>
    LIUNIAN_YEARS.map((year) => ({ animal: sx.slug, year: String(year) }))
  )
}

// Only listed sign/year pairs override the generic search snippet.
const INTENT_META: Record<string, { title: string; description: string }> = {
  'shu/2028': {
    title: 'Rat Horoscope 2028: Is It a Good Year for the Rat?',
    description: 'How does the Year of the Monkey affect the Rat? Explore the traditional Rat–Monkey pairing and what it means for work, love and shared expenses in 2028.',
  },
  'ji/2028': {
    title: 'Rooster Horoscope 2028: Career, Love and Money',
    description: 'Born in a Year of the Rooster? See how the 2028 Year of the Monkey relates to your sign, with practical ideas for work, relationships and everyday spending.',
  },
  'hu/2031': {
    title: 'Tiger 2031 Horoscope: Career, Love and Money in the Year of the Pig',
    description:
      'What does the Year of the Pig mean for people born in a Tiger year? Explore the Tiger–Pig pairing and how it relates to teamwork, relationships and money in 2031.',
  },
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ animal: string; year: string }>
}): Promise<Metadata> {
  const { animal, year } = await params
  const sx = getShengXiao(animal)
  const copy = getShengXiaoEn(animal)

  if (!sx || !copy || !LIUNIAN_YEARS.includes(Number(year))) return { title: 'Zodiac year not found' }

  const en = getLiunianEn(sx, Number(year))
  const intent = INTENT_META[`${sx.slug}/${year}`]
  return {
    title: intent?.title ?? `${year} ${copy.name} annual fortune: ${en.relationText}`,
    description:
      intent?.description ??
      `${year} (${en.ganZhi}) annual reading for the ${copy.name}: ${en.summary} Career, wealth, relationships, health and Tai Sui guidance.`,
    alternates: {
      canonical: `/en/shengxiao/${sx.slug}/${year}`,
      languages: triAlternates(`/shengxiao/${sx.slug}/${year}`),
    },
  }
}

export default async function EnShengXiaoYear({ params }: { params: Promise<{ animal: string; year: string }> }) {
  const { animal, year } = await params
  const yearNum = Number(year)
  const sx = getShengXiao(animal)
  const copy = getShengXiaoEn(animal)

  if (!sx || !copy || !LIUNIAN_YEARS.includes(yearNum)) notFound()

  return <ShengXiaoYearView locale="en" sx={sx} year={yearNum} />
}
