// 文章首屏排盘表单试点清单（2026-11-30）。
// 只放 slug，不放逻辑；三种语言的详情页共用。
// 选取依据：11 月各语言文章落点前几，且不是付费 SKU 型文章。
export type ArticlePilotLang = 'zh-Hans' | 'zh-Hant' | 'en'

const PILOTS: Record<ArticlePilotLang, Set<string>> = {
  'zh-Hans': new Set([
    '2027-dingwei-nian-yunshi',
    'bazi-geju-shi-shenme',
    'shenme-shi-bazi',
  ]),
  'zh-Hant': new Set([
    '2027-fantaishui',
    'zhentaiyangshi',
  ]),
  en: new Set([
    '2027-an-taisui-zenme-zuo',
  ]),
}

export function isArticleFormPilot(lang: ArticlePilotLang, slug: string): boolean {
  return PILOTS[lang].has(slug)
}
