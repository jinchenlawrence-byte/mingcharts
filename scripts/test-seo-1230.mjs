import assert from 'node:assert/strict'
import {generateMetadata as age} from '../src/app/tw/age/[roc]/page'
import {generateMetadata as animal} from '../src/app/en/shengxiao/[animal]/[year]/page'
import {AGE_REF_YEAR,rocRange,rocRow} from '../src/lib/ageData'
import {SHENGXIAO,LIUNIAN_YEARS} from '../src/lib/shengxiaoData'
for(const roc of rocRange()){
 const m=await age({params:Promise.resolve({roc:String(roc)})})
 const r=rocRow(roc)
 assert.equal(m.alternates.canonical,'/tw/age/'+roc)
 assert.ok(m.description.includes(String(r.year)) && m.title.includes(String(AGE_REF_YEAR)))
 if([63,69,79,86].includes(roc)){
  assert.ok(m.title.includes('生日後'+r.ageMax+'歲')&&m.title.includes('生日前'+r.ageMin+'歲'))
  console.log(m.title)
 }else assert.ok(m.title.startsWith('民國'+roc+'年次幾歲'))
}
for(const {slug} of SHENGXIAO)for(const year of LIUNIAN_YEARS){
 const m=await animal({params:Promise.resolve({animal:slug,year:String(year)})})
 assert.equal(m.title.startsWith('Rat Horoscope 2028'),slug==='shu'&&year===2028)
 assert.equal(m.title.startsWith('Tiger 2031 Horoscope'),slug==='hu'&&year===2031)
 assert.equal(m.alternates.canonical,'/en/shengxiao/'+slug+'/'+year)
}
console.log('PASS 51 ROC and 96 English pages')
