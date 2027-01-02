import Year2027Links from '@/components/Year2027Links'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { articles, ARTICLE_CATEGORIES } from '@/lib/articles'
import { CATEGORY_INTRO } from '@/lib/articleCategoryIntro'
import { hantAlternates } from '@/lib/hant-seo'
import { toHant } from '@/lib/hant'
import { SKUS, formatPriceUSD } from '@/lib/pricing'
import { relatedHantArticles } from '@/lib/relatedArticles'
import BirthQuickForm from '@/components/BirthQuickForm'
import PaipanCta from '@/components/PaipanCta'
import ArticleScrollDepth from '@/components/article/ArticleScrollDepth'
import { isArticleFormPilot } from '@/lib/articleFormPilot'
import { pathForLang } from '@/lib/lang'

// 繁体文章详情 / 分类（/tw/article/<slug>）
// 与简体页同构：一个 [slug] 路由同时承担「分类列表」与「文章详情」两种形态。
export function generateStaticParams() {
  return [
    ...articles.map((a) => ({ slug: a.slug })),
    ...ARTICLE_CATEGORIES.map((c) => ({ slug: c.slug })),
  ]
}

function articleIntro(article: (typeof articles)[number]) {
  if (article.slug === 'shilingri-chafa') {
    return {
      title: '十靈日是什麼？10 個日柱對照表與八字查詢方法',
      description: '十靈日是傳統八字中十組特定日柱的統稱。查法只看日柱，將日干和日支由上往下連起來，再跟下表核對。',
    }
  }
  return { title: toHant(article.title), description: toHant(article.description) }
}

function ShiLingGuide() {
  return (
    <section className="mb-6">
      <h2 className="text-xl font-bold text-ink mb-3">一、十靈日怎麼看？</h2>
      <table className="w-full table-fixed border-collapse text-center text-ink">
        <caption className="pb-2 text-sm text-ink-light">十靈日的 10 組日柱</caption>
        <tbody>
          {[
            ['甲辰', '乙亥', '丙辰', '丁酉', '戊午'],
            ['庚戌', '庚寅', '辛亥', '壬寅', '癸未'],
          ].map(row => (
            <tr key={row[0]}>
              {row.map(pair => <td key={pair} className="border border-gold/25 py-3 font-semibold">{pair}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hw-c-body mt-4">例如，日柱上方是「甲」、下方是「辰」，合起來是「甲辰」，就在表中。如果只有年柱是甲辰，日柱是甲子，就不算十靈日。</p>
      <p className="hw-c-body mt-2">戊午也列在六秀日中，同時看到兩個名稱是正常的。</p>
      <Link href="/tw#free-chart" className="hw-c-link inline-flex min-h-11 items-center">免費排盤，查我的日柱 →</Link>
    </section>
  )
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const article = articles.find((a) => a.slug === slug)
  const category = ARTICLE_CATEGORIES.find((c) => c.slug === slug)
  const languages = hantAlternates(`/article/${slug}`)
  if (article) {
    return {
      ...articleIntro(article),
      alternates: { canonical: `/tw/article/${slug}`, languages },
    }
  }
  if (category) {
    return {
      title: `${toHant(category.name)}文章大全 - 八字命理知識`,
      description: `${toHant(category.name)}相關的八字命理文章，系統講解${toHant(category.name)}的核心概念、查法與命理應用。`,
      alternates: { canonical: `/tw/article/${slug}`, languages },
    }
  }
  return { title: '文章未找到' }
}

export default async function HantArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const category = ARTICLE_CATEGORIES.find((c) => c.slug === slug)

  // ===== 分类列表 =====
  if (category) {
    const list = articles.filter((a) => a.category === category.slug)
    return (
      <div className="hw-wrap hw-c-pg">
        <div className="max-w-4xl mx-auto">
          <nav className="hw-c-back">
            <Link href="/tw">首頁</Link>
            <span className="mx-2">›</span>
            <Link href="/tw/article">命理知識</Link>
            <span className="mx-2">›</span>
            <span>{toHant(category.name)}</span>
          </nav>
          <h1 className="hw-c-h1">{toHant(category.name)}</h1>
          <p className="hw-lede">共 {list.length} 篇文章</p>
          {CATEGORY_INTRO[category.slug] && (
            <div className="hw-c-box mb-6 mt-4">
              <p className="hw-c-body">{toHant(CATEGORY_INTRO[category.slug])}</p>
            </div>
          )}
          {/* 合婚分類入口（2026-11-12 B 階段） */}
          {category.slug === 'hemun' && (
            <div className="hw-c-box mb-6">
              <p className="hw-c-body mb-3">
                不想先讀方法、只想看結果：用雙方生日合一次婚，不用對方的出生時辰，夫妻宮、雙方日干、配偶星三項當場就能看。
              </p>
              <Link href="/tw/hemun" className="hw-c-link text-sm">
                開始合婚 →
              </Link>
            </div>
          )}
          <div className="space-y-4">
            {list.map((a) => (
              <Link
                key={a.slug}
                href={`/tw/article/${a.slug}`}
                className="hw-c-box p-5! hover:shadow-md transition-shadow block"
              >
                <h2 className="font-bold text-ink mb-2 text-lg">{toHant(a.title)}</h2>
                <p className="text-sm text-ink-light">{toHant(a.description)}</p>
              </Link>
            ))}
          </div>
          <div className="mt-8">
            <Link href="/tw/article" className="hw-c-back">← 返回全部命理知識</Link>
          </div>
        </div>
      </div>
    )
  }

  // ===== 文章详情 =====
  const article = articles.find((a) => a.slug === slug)
  if (!article) notFound()

  // ★ 相关文章：同分类优先，不足按关键词重合跨分类补位（relatedHantArticles 是确定性函数）
  //   只取同分类会让边缘分类的相关块空缺，文章页之间缺乏横向通路 → 抓取优先级下降。
  const related = relatedHantArticles(article, 6)
  const catName = toHant(ARTICLE_CATEGORIES.find((c) => c.slug === article.category)?.name ?? '')
  const { title, description } = articleIntro(article)
  const cta = article.cta
  const pilot = isArticleFormPilot('zh-Hant', article.slug)

  const BASE = 'https://www.mingcharts.com'
  const articleUrl = `${BASE}/tw/article/${article.slug}`
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${articleUrl}#article`,
        headline: title,
        description: description,
        // ★ 与简体页区分：繁体页声明 zh-Hant，否则结构化数据与 hreflang 自相矛盾
        inLanguage: 'zh-Hant',
        mainEntityOfPage: { '@type': 'WebPage', '@id': articleUrl },
        author: { '@type': 'Organization', name: '明理 MingCharts', url: BASE },
        publisher: { '@id': `${BASE}/#org` },
        isPartOf: { '@id': `${BASE}/#site` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: '首頁', item: `${BASE}/tw` },
          { '@type': 'ListItem', position: 2, name: '命理知識', item: `${BASE}/tw/article` },
          { '@type': 'ListItem', position: 3, name: catName, item: `${BASE}/tw/article/${article.category}` },
          { '@type': 'ListItem', position: 4, name: title, item: articleUrl },
        ],
      },
    ],
  }

  return (
    <div className="hw-wrap hw-c-pg">
      <div className="max-w-3xl mx-auto">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <nav className="hw-c-back">
          <Link href="/tw">首頁</Link>
          <span className="mx-2">›</span>
          <Link href="/tw/article">命理知識</Link>
          <span className="mx-2">›</span>
          <Link href={`/tw/article/${article.category}`}>{catName}</Link>
          <span className="mx-2">›</span>
          <span>正文</span>
        </nav>

        <article className="hw-c-box p-4! sm:p-6! md:p-8! mb-6">
          <div className="mb-4">
            <span className="inline-block bg-gold/10 text-ink/70 text-xs px-2 py-1 rounded">{catName}</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-ink mb-4 leading-tight">{title}</h1>
          <p className="text-ink-light text-sm border-b border-amber-100 pb-4 mb-6">{description}</p>
          {(article.slug === '2027-dingwei-nian-yunshi' || article.slug === '2027-fantaishui' || article.slug === '2027-fan-taisui-shengxiao') && (
            <Year2027Links hant from="article" />
          )}

          {/* 首屏排盤入口（2026-11-30 試點） */}
          {pilot && (
            <div id="article-paipan" className="scroll-mt-24">
              <BirthQuickForm
                locale="zh-Hant"
                chartPath={pathForLang('/chart', 'zh-Hant')}
                trackSlot="article_top_form"
                compact
                idPrefix="article-quick"
              />
            </div>
          )}

          {/* 合婚文章首段入口（2026-11-12 B 階段） */}
          {article.slug === 'bazi-hehun-zenme-kan' && (
            <p className="text-[15px] text-ink/80 leading-relaxed bg-gold/5 border border-gold/15 rounded px-4 py-3 mb-6">
              不想先讀方法、只想看結果：
              <Link href="/tw/hemun" className="hw-c-link">用雙方生日合一次婚</Link>
              ——不用對方的出生時辰，夫妻宮、雙方日干、配偶星三項當場就能看。
            </p>
          )}

          <div id="article-body" className="prose prose-amber max-w-none">
            {article.sections.map((section, i) => article.slug === 'shilingri-chafa' && i === 0 ? (
              <ShiLingGuide key={i} />
            ) : (
              <section key={i} className="mb-6">
                <h2 className="text-xl font-bold text-ink mb-3">{toHant(section.heading)}</h2>
                {section.body.map((p, j) => (
                  <p key={j} className="text-ink/70 leading-loose mb-3 text-[15px]">{toHant(p)}</p>
                ))}
              </section>
            ))}
          </div>

          <ArticleScrollDepth targetId="article-body" slug={article.slug} />

          <div className="mt-8 pt-6 border-t border-amber-100 text-sm text-ink-light">
            <p>聲明：本文為命理知識科普，內容基於傳統命理經典整理，僅供學習參考，不構成人生決策建議。</p>
          </div>
        </article>

        <div className="hw-c-cta mb-6">
          <h2 className="hw-c-secTitle">{cta ? toHant(cta.title) : '學以致用，排盤看看自己的八字'}</h2>
          <p className="hw-c-dx">
            {cta ? toHant(cta.desc) : '輸入出生時辰，獲取您的八字命盤、格局旺衰、大運流年完整分析'}
          </p>
          <PaipanCta
            href={pilot ? '#article-paipan' : (cta ? (cta.hantHref ?? cta.href) : pathForLang('/', 'zh-Hant'))}
            slot="article_bottom"
            className="hw-c-btnBig"
          >{cta ? toHant(cta.text) : '免費排盤'} →</PaipanCta>
          {cta?.priceSku && (
            <p className="mt-3 text-xs text-ink-light">
              {formatPriceUSD(SKUS[cta.priceSku].priceUSD)} · 一次性購買，解鎖後永久回看
            </p>
          )}
        </div>

        {related.length > 0 && (
          <div className="hw-c-box p-6!">
            <h2 className="hw-c-secTitle">相關文章</h2>
            <ul className="space-y-2">
              {related.map((a) => (
                <li key={a.slug}>
                  <Link href={`/tw/article/${a.slug}`} className="hw-c-link text-sm">
                    • {toHant(a.title)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}
