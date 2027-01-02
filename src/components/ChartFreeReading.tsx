import Link from 'next/link'
import { branchEn, zodiacEn } from '@/lib/enTerms'
import { pathForLang, type SiteLang } from '@/lib/lang'
import { zonedNow } from '@/lib/liunianFree'
import { LIUNIAN_YEARS, SHENGXIAO } from '@/lib/shengxiaoData'

const traditional: Record<string, string> = { 龙: '龍', 马: '馬', 鸡: '雞', 猪: '豬' }
const cycle = ['Wood', 'Fire', 'Earth', 'Metal', 'Water']
const names = ['木', '火', '土', '金', '水']
const linkStyle = 'hw-c-link inline-flex min-h-11 items-center font-medium'

export function ElementExample({ locale, element }: { locale: SiteLang; element: string }) {
  const en = locale === 'en'
  const tw = locale === 'zh-Hant'
  const labels = en ? cycle : names
  const index = labels.indexOf(element)
  if (index < 0) return null
  const generates = labels[(index + 1) % 5]
  const controls = labels[(index + 2) % 5]
  return (
    <div className="mt-3 border-l-2 border-gold/40 pl-3 text-sm text-ink">
      <p className="leading-relaxed">
        {en
          ? `Your Day Master belongs to ${element}. In the Five Elements cycle, ${element} generates ${generates} and controls ${controls}.`
          : tw
            ? `你的日主屬${element}。以${element}為例，${element}生${generates}，${element}剋${controls}。`
            : `你的日主属${element}。以${element}为例，${element}生${generates}，${element}克${controls}。`}
      </p>
      <Link prefetch={false} className={linkStyle} href={pathForLang('/article/wuxing-xiangsheng-xiangke', locale)}>
        {en ? 'How the five elements interact' : tw ? '讀懂五行相生相剋' : '读懂五行相生相克'} →
      </Link>
    </div>
  )
}

export function ZodiacReading({ locale, branch }: { locale: SiteLang; branch: string }) {
  // Use the computed Year Pillar, including dates before the Start of Spring.
  const sign = SHENGXIAO.find(item => item.zhi === branch)
  const en = locale === 'en'
  const tw = locale === 'zh-Hant'
  const year = zonedNow(null).year
  const name = sign?.name ?? ''
  const animal = en ? zodiacEn(name) : tw ? traditional[name] ?? name : name
  const path = sign ? `/shengxiao/${sign.slug}` : '/shengxiao'

  return (
    <section id="chart-zodiac" aria-labelledby="chart-zodiac-title" className="hw-c-box mt-5 scroll-mt-24">
      <h2 id="chart-zodiac-title" className="hw-c-secTitle">
        {en ? 'Free zodiac guides' : tw ? '免費生肖解讀' : '免费生肖解读'}
      </h2>
      {sign && <p className="text-sm leading-relaxed text-ink">
        {en
          ? `The branch of your Year Pillar is ${branchEn(branch)}, the sign of the ${animal}. These guides cover everyone with this sign.`
          : tw
            ? `年柱下方的「${branch}」對應生肖${animal}。這裡按生肖解讀，適用於所有屬${animal}的人。`
            : `年柱下方的「${branch}」对应生肖${animal}。这里按生肖解读，适用于所有属${animal}的人。`}
      </p>}
      <div className="mt-1 flex flex-wrap gap-x-6 text-sm">
        <Link prefetch={false} className={linkStyle} href={pathForLang(path, locale)}>
          {sign ? (en ? `Explore the ${animal} sign` : tw ? `屬${animal}的性格特點` : `属${animal}的性格特点`) : en ? 'All zodiac signs' : '十二生肖'} →
        </Link>
        {sign && LIUNIAN_YEARS.includes(year) && (
          <Link prefetch={false} className={linkStyle} href={pathForLang(`${path}/${year}`, locale)}>
            {en ? `${animal} horoscope for ${year}` : tw ? `${year} 年屬${animal}運勢` : `${year} 年属${animal}运势`} →
          </Link>
        )}
      </div>
    </section>
  )
}
