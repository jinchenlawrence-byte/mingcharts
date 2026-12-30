import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime.js'
import ChartAnnual from '../src/components/ChartAnnual'
import { chartInput, linkedInput, rememberChart } from '../src/lib/chartAnnual'
import { zonedNow } from '../src/lib/liunianFree'
const storage = new Map()
globalThis.sessionStorage = { getItem:k=>storage.get(k), setItem:(k,v)=>storage.set(k,v), removeItem:k=>storage.delete(k) }
const year = zonedNow(null).year + 1
const params = new URLSearchParams('year='+year+'&fromChart=1')
for (const [locale,path] of [['zh-Hant','/tw'],['zh-Hans',''],['en','/en']]) {
  const chart = {input:{year:1984,month:5,day:2,hour:12,minute:0,gender:0},hourUnknown:true}
  const input = {locale, year, formData:{year:'1984',month:'5',day:'2',hour:'',minute:'',gender:0},birth:{mode:'zone',zone:'Asia/Tokyo'}}
  globalThis.localStorage = {getItem:()=>JSON.stringify(chart)}
  rememberChart(input,chart)
  const html = renderToStaticMarkup(createElement(AppRouterContext.Provider,{value:{}},createElement(ChartAnnual.default ?? ChartAnnual,{chart,locale})))
  assert.ok(html.includes(path+'/liunian?year='+year+'&amp;fromChart=1#annual-details'))
  assert.ok(!html.includes('1984') && html.includes('19.99'))
  assert.deepEqual(linkedInput(params,locale,year-1),input)
  for(const extra of ['&resume=x','&annualForm=x','&year=2027','&fromChart=1']) assert.equal(linkedInput(new URLSearchParams(params+extra),locale,year-1),null)
  assert.equal(chartInput(chart,locale,year+1),null)
  assert.equal(chartInput({...chart,hourUnknown:false},locale,year-1),null)
  chart.input.day++
  assert.equal(linkedInput(params,locale,year-1),null)
  const now=Date.now
  Date.now=()=>now()+16*60000
  assert.equal(chartInput({...chart,input:{...chart.input,day:2}},locale,year-1),null)
  Date.now=now
}
console.log('Chart to annual: 3 locales, prefill, privacy, return priority, expiry passed')
