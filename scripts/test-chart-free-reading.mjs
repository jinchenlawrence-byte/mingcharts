// Run with node --import tsx scripts/test-chart-free-reading.mjs
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ElementExample, ZodiacReading } from '../src/components/ChartFreeReading.tsx'
import { LIUNIAN_YEARS, SHENGXIAO } from '../src/lib/shengxiaoData.ts'
import { zonedNow } from '../src/lib/liunianFree.ts'

const render = (component, props) => renderToStaticMarkup(createElement(component, props))
const year = zonedNow(null).year
for (const [locale, prefix] of [['zh-Hans', ''], ['zh-Hant', '/tw'], ['en', '/en']]) {
  for (const { zhi, slug } of SHENGXIAO) {
    const html = render(ZodiacReading, { locale, branch: zhi })
    const path = prefix + '/shengxiao/' + slug
    assert.ok(html.includes(`href="${path}"`))
    assert.equal(html.includes(`href="${path}/${year}"`), LIUNIAN_YEARS.includes(year))
    assert.doesNotMatch(html, /undefined|NaN|\?/)
  }
  const fallback = render(ZodiacReading, { locale, branch: '' })
  assert.ok(fallback.includes(`href="${prefix}/shengxiao"`))
  assert.equal(fallback.match(/href=/g).length, 1)
  for (const [cn, en, next, controlled] of [
    ['木','Wood','火','土'], ['火','Fire','土','金'], ['土','Earth','金','水'],
    ['金','Metal','水','木'], ['水','Water','木','火'],
  ]) {
    const html = render(ElementExample, { locale, element: locale === 'en' ? en : cn })
    assert.ok(html.includes(`href="${prefix}/article/wuxing-xiangsheng-xiangke"`))
    if (locale !== 'en') {
      assert.ok(html.includes(cn + '生' + next))
      assert.ok(html.includes(cn + (locale === 'zh-Hant' ? '剋' : '克') + controlled))
    }
  }
  console.log(locale, 'PASS 12 signs, fallback and 5 elements')
}
