import type { SiteLang } from '@/lib/lang'

type Props = { locale: SiteLang; stem: string; element: string; count: number; estimated?: boolean }

export default function ChartReadingGuide({ locale, stem, element, count, estimated }: Props) {
  const en = locale === 'en'
  const tw = locale === 'zh-Hant'
  const note = en
    ? `The top character in the Day column, ${stem}, is your Day Master. ${count} of the eight characters belong to ${element}. This count alone cannot tell you how strong the element is.`
    : tw
      ? `日柱上方的「${stem}」就是日主。八個字中有 ${count} 個屬${element}，單看數量無法判斷五行強弱。`
      : `日柱上方的「${stem}」就是日主。八个字中有 ${count} 个属${element}，单看数量无法判断五行强弱。`

  return (
    <aside className="mt-3 rounded-lg border border-gold/20 bg-paper-dark/30 px-3 pt-3 text-sm text-ink">
      <p className="leading-relaxed">
        {estimated && <strong>{en ? 'Noon estimate · ' : tw ? '午時試算 · ' : '午时试算 · '}</strong>}
        {note}
      </p>
      <div className="flex flex-wrap gap-x-5">
        <a href="#chart-elements" className="hw-c-link inline-flex min-h-11 items-center">{en ? 'Five Elements' : '五行分布'} ↓</a>
        <a href="#chart-cycles" className="hw-c-link inline-flex min-h-11 items-center">{en ? 'Luck Pillars' : tw ? '大運時間表' : '大运时间表'} ↓</a>
        <a href="#chart-zodiac" className="hw-c-link inline-flex min-h-11 items-center">{en ? 'Zodiac guide' : tw ? '生肖與年運' : '生肖与年运'} ↓</a>
      </div>
    </aside>
  )
}
