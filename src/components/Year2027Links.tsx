import Link from 'next/link'

type Props = {
  hant: boolean
  from: 'overview' | 'article' | 'animal' | 'taohua'
}

export default function Year2027Links({ hant, from }: Props) {
  const overview = hant ? '/tw/liunian/2027' : '/liunian/2027'
  const linkClass = 'hw-c-link inline-flex min-h-11 items-center justify-center rounded border border-gold/30 bg-paper-dark/30 px-3 text-sm font-medium'

  return (
    <nav aria-label={hant ? '2027 年運速查' : '2027 年运速查'} className="my-4 flex flex-wrap gap-2">
      {from !== 'overview' && (
        <Link className={linkClass} href={overview}>
          {hant ? '2027 犯太歲速查' : '2027 犯太岁速查'}
        </Link>
      )}
      {from !== 'animal' && (
        <Link className={linkClass} href={from === 'overview' ? '#zodiac-2027' : overview + '#zodiac-2027'}>
          {hant ? '選生肖看運勢' : '选生肖看运势'}
        </Link>
      )}
      {from !== 'taohua' && (
        <Link className={linkClass} href="/tw/taohua/2027">
          {hant ? '免費查 2027 桃花' : '免费查 2027 桃花（繁体）'}
        </Link>
      )}
    </nav>
  )
}
