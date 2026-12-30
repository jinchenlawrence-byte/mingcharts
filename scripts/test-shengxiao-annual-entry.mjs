import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SHENGXIAO } from '../src/lib/shengxiaoData'
import { formatPriceUSD, SKUS } from '../src/lib/pricing'
import { ShengXiaoYearView } from '../src/components/shengxiao/ShengXiaoYearView'

let count = 0
for (const sx of SHENGXIAO) {
  for (const locale of ['zh-Hant', 'zh-Hans', 'en']) {
    for (const year of [2027, 2028]) {
      const html = renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: {} }, createElement(ShengXiaoYearView, { sx, locale, year })))
      const prefix = locale === 'zh-Hant' ? '/tw' : locale === 'en' ? '/en' : ''
      assert.ok(html.includes('href="' + prefix + '/liunian?year=' + year + '"'))
      const experiment = year === 2028 || locale === 'zh-Hant'
      const entries = html.match(/<aside[^>]*aria-label="(?:個人年運報告|个人年运报告|Personal annual report)"[^>]*>.*?<\/aside>/gs) || []
      assert.equal(entries.length, experiment ? 1 : 0, sx.slug + locale + year)
      if (experiment) {
        assert.ok(entries[0].includes('href="' + prefix + '/liunian?year=' + year + '"'))
        assert.ok(entries[0].includes(formatPriceUSD(SKUS.annual_report.priceUSD)))
        assert.ok(entries[0].includes(locale === 'en' ? 'three years' : '含三年'))
        assert.equal(entries[0].includes('data-annual-sample'), year === 2028)
        if (year === 2028) assert.ok(html.indexOf('<h1') < html.indexOf('<form'))
        assert.ok(html.indexOf('<form') >= 0 && html.indexOf('<form') < html.indexOf(entries[0]))
      }
      count++
    }
  }
}
assert.equal(count, 72)
console.log('Annual report CTA render checks passed:', count)
