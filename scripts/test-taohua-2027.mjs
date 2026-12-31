// 2027 丁未年桃花查詢 —— 規則、邊界、表單、埋點與嚴格模式守護
// 運行：npx tsx scripts/test-taohua-2027.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  TAO_HUA, ZHI_ORDER, hongLuanOf, tianXiOf, taoHuaOf, isZhi,
} from '../src/lib/taohuaTables.ts'
import {
  evaluateTaohua2027, validateTaohuaForm, buildTaohuaPayload, taohuaInputFromChart,
  submitTaohuaPaipan, taohuaUiReducer, initialTaohuaUiState, taohuaApiError,
  TAOHUA_YEAR, TAOHUA_YEAR_ZHI, TAOHUA_YEAR_GANZHI,
} from '../src/lib/taohua2027.ts'
import {
  taohuaSourceCode, sanitizeTaohuaProps, createOnceGuard, createSubmitGate, TAOHUA_EVENTS,
} from '../src/lib/taohuaTrack.ts'
import { paipan } from '../src/lib/paipan.ts'

let passed = 0
const ok = (cond, msg) => {
  assert.ok(cond, msg)
  passed++
}

console.log('—— ① 查表單一事實源與固定流年 ——')
{
  ok(TAOHUA_YEAR === 2027 && TAOHUA_YEAR_ZHI === '未' && TAOHUA_YEAR_GANZHI === '丁未', '固定流年為 2027 丁未')
  assert.deepEqual(TAO_HUA, { '申子辰': '酉', '寅午戌': '卯', '巳酉丑': '午', '亥卯未': '子' })
  ok(!Object.values(TAO_HUA).includes('未'), '未不在四桃花之列')
  ok(taoHuaOf('申') === '酉' && taoHuaOf('午') === '卯' && taoHuaOf('丑') === '午' && taoHuaOf('未') === '子', '桃花四組查法正確')
  ok(ZHI_ORDER.length === 12 && ZHI_ORDER.every(isZhi), '十二地支齊備')
  ok(hongLuanOf('申') === '未' && tianXiOf('寅') === '未', '申紅鸞在未、寅天喜在未')
  for (const z of ZHI_ORDER) {
    ok(isZhi(hongLuanOf(z)) && isZhi(tianXiOf(z)), `年支 ${z} 的紅鸞天喜皆有查表`)
    ok(!(hongLuanOf(z) === '未' && tianXiOf(z) === '未'), `年支 ${z} 紅鸞天喜不同時命中`)
  }
  const paipanSrc = readFileSync(new URL('../src/lib/paipan.ts', import.meta.url), 'utf8')
  ok(paipanSrc.includes("from './taohuaTables'"), '排盤引擎改由單一來源匯入查表')
  ok(!/const TAO_HUA|const HONG_LUAN|const TIAN_XI|const SAN_HE_GROUP/.test(paipanSrc), '排盤引擎不再保留第二份查表')
}

console.log('—— ② 窮舉 12 年支 × 12 日支（144 組，非真實命盤）——')
{
  let combos = 0
  for (const y of ZHI_ORDER) {
    for (const d of ZHI_ORDER) {
      combos++
      const r = evaluateTaohua2027({ yearZhi: y, dayZhi: d, hourKnown: false })
      ok(!!r, `${y}+${d} 應可判定`)
      ok(r.yearZhi === y && r.dayZhi === d, `${y}+${d} 來源柱位一致`)
      ok(r.pillars.find((p) => p.key === 'year')?.zhi === y, '年柱地支等於年支')
      ok(r.pillars.find((p) => p.key === 'day')?.zhi === d, '日柱地支等於日支')
      ok(r.pillars.find((p) => p.key === 'hour')?.known === false, '未知時辰時時柱不列入已知柱')

      ok(r.yearStars.hongLuanHit === (y === '申'), `${y} 年支紅鸞命中僅申`)
      ok(r.yearStars.tianXiHit === (y === '寅'), `${y} 年支天喜命中僅寅`)
      ok(!(r.yearStars.hongLuanHit && r.yearStars.tianXiHit), `${y} 紅鸞天喜不同時命中`)
      ok(r.yearStars.hit === (y === '申' ? 'hongluan' : y === '寅' ? 'tianxi' : null), `${y} 流年命中標記正確`)
      if (y === '申') {
        ok(r.yearStars.text === '年支申，紅鸞落在未。2027 正逢未年，傳統上會留意婚戀喜事。', '申年支紅鸞文案逐字一致')
      } else if (y === '寅') {
        ok(r.yearStars.text === '年支寅，天喜落在未。喜事也可能來自家人或朋友。', '寅年支天喜文案逐字一致')
      } else {
        ok(r.yearStars.text === '這兩顆星今年未逢未，仍可看下方夫妻宮', `${y} 其他年支文案逐字一致`)
      }

      ok((r.spouse.relation === '六合') === (d === '午'), `${d} 日支六合僅午`)
      ok((r.spouse.relation === '六沖') === (d === '丑'), `${d} 日支六沖僅丑`)
      ok((r.spouse.relation === 'none') === (d !== '午' && d !== '丑'), `${d} 其他日支不硬判合沖`)
      if (d === '午') {
        ok(r.spouse.text.includes('午未六合') && r.spouse.text.includes('合不保證結婚'), '六合文案含午未六合與不免責聲明')
      } else if (d === '丑') {
        ok(r.spouse.text.includes('丑未六沖') && r.spouse.text.includes('沖不判分手'), '六沖文案含丑未六沖與不判分手')
      } else {
        ok(r.spouse.text.includes('未見六合或六沖'), `${d} 其他日支顯示未見六合或六沖`)
        ok(!r.spouse.text.includes('完全無關係'), `${d} 其他日支不寫完全無關係`)
      }

      ok(r.taoHua.targets.length >= 1 && !r.taoHua.targets.includes('未'), `${y}+${d} 本命桃花位不含未`)
      ok(r.tip.length > 0 && !r.tip.includes('脫單率'), `${y}+${d} 有一句具體提示且不承諾脫單率`)
      ok(!r.boundary.yearUncertain, `${y}+${d} 非立春日期不誤報年界不確定`)
      ok(r.boundary.dayUncertain === true, `${y}+${d} 未知時辰時標明日界不確定`)
    }
  }
  ok(combos === 144, '窮舉 144 組')
}

console.log('—— ③ 指定組合與本命桃花分離 ——')
{
  const shenWu = evaluateTaohua2027({ yearZhi: '申', dayZhi: '午', hourKnown: false })
  ok(shenWu.yearStars.hongLuanHit && shenWu.spouse.relation === '六合', '申+午 → 紅鸞且六合')
  ok(shenWu.tip.includes('兩個訊號都在'), '申+午提示點出兩個訊號')

  const yinChou = evaluateTaohua2027({ yearZhi: '寅', dayZhi: '丑', hourKnown: false })
  ok(yinChou.yearStars.tianXiHit && yinChou.spouse.relation === '六沖', '寅+丑 → 天喜且六沖')

  const wuZi = evaluateTaohua2027({ yearZhi: '午', dayZhi: '子', hourKnown: false })
  ok(wuZi.yearStars.hit === null && wuZi.spouse.relation === 'none', '午+子 → 兩星未逢、夫妻宮無六合六沖')
  ok(wuZi.yearStars.text === '這兩顆星今年未逢未，仍可看下方夫妻宮', '午+子流年文案')
  ok(wuZi.spouse.text.includes('未見六合或六沖'), '午+子夫妻宮文案')

  // 年支申 + 已知月支酉 → 本命桃花命中月柱，且與流年分開
  const shenMonthYou = evaluateTaohua2027({ yearZhi: '申', dayZhi: '子', monthZhi: '酉', hourKnown: false })
  ok(shenMonthYou.taoHua.hits.length === 1 && shenMonthYou.taoHua.hits[0].pillar === 'month' && shenMonthYou.taoHua.hits[0].zhi === '酉', '年支申＋月支酉 → 本命桃花命中月柱')
  ok(shenMonthYou.taoHua.targets.length === 1 && shenMonthYou.taoHua.targets[0] === '酉', '年支申與日支子同局，桃花位去重為酉')
  ok(shenMonthYou.taoHua.text.includes('月柱（酉）'), '命中柱位清楚列出')
  ok(shenMonthYou.yearStars.hongLuanHit === true, '流年紅鸞仍獨立判定')
  ok(!shenMonthYou.taoHua.text.includes('流年'), '本命桃花文案不把本命命中寫成流年命中')

  // 未知時辰：只有假設時柱見酉，不得當命中證據
  const unknownHour = evaluateTaohua2027({ yearZhi: '申', dayZhi: '子', monthZhi: '午', hourZhi: '酉', hourKnown: false })
  ok(unknownHour.taoHua.hits.length === 0, '未知時辰不把時柱當命中證據')
  ok(unknownHour.taoHua.text === '已知命柱未見咸池，這一項不能判定有沒有姻緣', '未知時辰未見時使用指定文案')
  ok(unknownHour.taoHua.hourExcluded === true && unknownHour.taoHua.hourNote.includes('時柱未列入'), '未知時辰標明時柱未列入')
  ok(unknownHour.boundary.dayUncertain === true, '未知時辰標明日界不確定')

  const knownHour = evaluateTaohua2027({ yearZhi: '申', dayZhi: '子', monthZhi: '午', hourZhi: '酉', hourKnown: true })
  ok(knownHour.taoHua.hits.length === 1 && knownHour.taoHua.hits[0].pillar === 'hour' && knownHour.taoHua.hits[0].zhi === '酉', '已知時辰才可列時柱命中')
  ok(knownHour.taoHua.text.includes('時柱（酉）'), '已知時辰命中時柱顯示於命中柱')

  // 去重：年支申、日支子同桃花位酉；月柱酉 + 時柱酉（已知）只各列一次
  const dedupe = evaluateTaohua2027({ yearZhi: '申', dayZhi: '子', monthZhi: '酉', hourZhi: '酉', hourKnown: true })
  ok(dedupe.taoHua.hits.length === 2, '多柱命中時每柱只列一次')
  ok(dedupe.taoHua.hits.map((h) => h.pillar).join(',') === 'month,hour', '命中柱順序與去重正確')

  // 缺值 → 無法判定，不默認為未命中
  ok(evaluateTaohua2027({ yearZhi: '', dayZhi: '子', hourKnown: false }) === null, '年支缺值回傳無法判定')
  ok(evaluateTaohua2027({ yearZhi: '申', dayZhi: 'X', hourKnown: false }) === null, '日支非法回傳無法判定')
  ok(taohuaInputFromChart({ pillars: { year: {}, day: { zhi: '子' } } }, {
    year: 1990, month: 6, day: 15, hour: 10, minute: 0, hourKnown: true, minuteKnown: true, gender: 1,
  }) === null, '四柱回應缺年支時回傳 null')
}

console.log('—— ④ 出生立春前後與邊界提示（走真實排盤引擎）——')
{
  const formOf = (o) => ({
    year: o.year, month: o.month, day: o.day, hour: o.hour ?? 12, minute: o.minute ?? 0,
    hourKnown: o.hourKnown ?? true, minuteKnown: o.minuteKnown ?? true, gender: 1,
  })
  // 1968 立春在 2 月 5 日 02:07：2/4 仍丁未（未），2/5 已戊申（申）
  const cBefore = paipan({ year: 1968, month: 2, day: 4, hour: 12, minute: 0, gender: 1, timezoneOffset: 0 })
  const cAfter = paipan({ year: 1968, month: 2, day: 5, hour: 12, minute: 0, gender: 1, timezoneOffset: 0 })
  ok(cBefore.pillars.year.zhi === '未' && cAfter.pillars.year.zhi === '申', '立春前後年柱分別為未與申')
  const eBefore = evaluateTaohua2027(taohuaInputFromChart(cBefore, formOf({ year: 1968, month: 2, day: 4, hour: 12 })))
  const eAfter = evaluateTaohua2027(taohuaInputFromChart(cAfter, formOf({ year: 1968, month: 2, day: 5, hour: 12 })))
  ok(eBefore.yearStars.hongLuanHit === false && eAfter.yearStars.hongLuanHit === true, '立春前後流年紅鸞判定隨年支改變')

  // 2027 立春在 2 月 4 日 09:46：當日 0 點仍丙午（午），23 點已丁未（未）
  const y2027a = paipan({ year: 2027, month: 2, day: 4, hour: 0, minute: 0, gender: 1, timezoneOffset: 0 })
  const y2027b = paipan({ year: 2027, month: 2, day: 4, hour: 23, minute: 0, gender: 1, timezoneOffset: 0 })
  ok(y2027a.pillars.year.zhi === '午' && y2027b.pillars.year.zhi === '未', '2027 立春當日換年時刻正確')

  // 時辰不詳 + 立春附近 → 年界與日界都不確定
  const noon = paipan({ year: 1968, month: 2, day: 4, hour: 12, minute: 0, gender: 1, timezoneOffset: 0 })
  const iUnknown = taohuaInputFromChart(noon, formOf({ year: 1968, month: 2, day: 4, hourKnown: false, minuteKnown: false }))
  ok(iUnknown.yearBoundaryUncertain === true && iUnknown.dayBoundaryUncertain === true, '立春附近＋時辰不詳 → 年界日界不確定')
  const eUnknown = evaluateTaohua2027(iUnknown)
  ok(eUnknown.boundary.notices.some((n) => n.includes('受影響項目：本命桃花（年支查法）、流年紅鸞與天喜')), '年界提示列出受影響項目')
  ok(eUnknown.boundary.notices.some((n) => n.includes('受影響項目：本命桃花（日支查法）、夫妻宮')), '日界提示列出受影響項目')
  ok(eUnknown.boundary.notices.some((n) => n.includes('時柱未列入本命桃花判斷')), '時辰不詳提示時柱未列入')

  // 時辰已知但分鐘未填 + 立春附近 → 年界不確定、日界確定
  const iMinuteMissing = taohuaInputFromChart(noon, formOf({ year: 1968, month: 2, day: 4, hour: 12, minuteKnown: false }))
  ok(iMinuteMissing.yearBoundaryUncertain === true, '立春附近＋分鐘未填 → 年界不確定')
  ok(iMinuteMissing.dayBoundaryUncertain === false, '時辰已知時日界不標不確定')

  // 非立春日期 + 分鐘未填 → 不誤報年界
  const jun = paipan({ year: 1990, month: 6, day: 15, hour: 10, minute: 0, gender: 1, timezoneOffset: 0 })
  const iJun = taohuaInputFromChart(jun, formOf({ year: 1990, month: 6, day: 15, hour: 10, minuteKnown: false }))
  ok(iJun.yearBoundaryUncertain === false, '非立春日期不誤報年界')
}

console.log('—— ⑤ 表單驗證、payload 與失敗重試 ——')
{
  const base = { year: '1990', month: '6', day: '15', hour: '10', minute: '30', gender: 1, hourUnknown: false }
  ok(validateTaohuaForm(base).ok === true, '完整表單通過')
  ok(validateTaohuaForm({ ...base, month: '2', day: '31' }).ok === false, '不存在的日期被拒')
  ok(validateTaohuaForm({ ...base, year: '1899' }).ok === false, '超出年份範圍被拒')
  ok(validateTaohuaForm({ ...base, hour: '' }).ok === false, '未勾時辰不詳又沒填時辰被拒')
  ok(validateTaohuaForm({ ...base, minute: '60' }).ok === false, '非法分鐘被拒')
  const unknown = validateTaohuaForm({ ...base, hour: '', minute: '', hourUnknown: true })
  ok(unknown.ok && unknown.parsed.hourKnown === false && unknown.parsed.hour === 12 && unknown.parsed.minute === 0, '時辰不詳以正午推算並標記未知')
  const p1 = buildTaohuaPayload(unknown.parsed, { mode: 'city', cityId: 'c1' })
  ok(p1.locale === 'zh-Hant' && p1.birthCityId === 'c1' && p1.hour === 12, 'payload 帶 locale 與城市')
  ok(!('hourKnown' in p1), 'payload 不夾帶 UI 狀態')
  const p2 = buildTaohuaPayload(unknown.parsed, { mode: 'zone', zone: 'Asia/Taipei', lng: 121.5 })
  ok(p2.birthZone === 'Asia/Taipei' && p2.birthLng === 121.5, 'payload 帶時區與經度')

  let calls = 0
  const outNet = await submitTaohuaPaipan(async () => { calls++; throw new Error('offline') }, p1)
  ok(outNet.ok === false && outNet.reason === 'network', '網路失敗回傳 network')
  const out400 = await submitTaohuaPaipan(async () => new Response(
    JSON.stringify({ error: '日期不合法：2027-2-31' }), { status: 400, headers: { 'Content-Type': 'application/json' } },
  ), p1)
  ok(out400.ok === false && out400.reason === 'http' && out400.message.includes('出生日期'), '400 錯誤轉為繁體友善訊息')
  const out500 = await submitTaohuaPaipan(async () => new Response('oops', { status: 500 }), p1)
  ok(out500.ok === false && out500.reason === 'server', '500 回傳 server')
  ok(calls === 1, '失敗不影響後續重試')

  const chartResp = {
    success: true,
    data: {
      pillars: {
        year: { zhi: '申', ganZhi: '壬申' },
        month: { zhi: '酉', ganZhi: '己酉' },
        day: { zhi: '午', ganZhi: '丙午' },
        hour: { zhi: '卯', ganZhi: '辛卯' },
      },
      timezoneOffsetApplied: 0,
    },
  }
  const outOk = await submitTaohuaPaipan(async () => new Response(
    JSON.stringify(chartResp), { status: 200, headers: { 'Content-Type': 'application/json' } },
  ), p1)
  ok(outOk.ok === true, '重試成功取得四柱回應')
  const input = taohuaInputFromChart(outOk.chart, unknown.parsed)
  const result = evaluateTaohua2027(input)
  ok(result && result.yearZhi === '申' && result.dayZhi === '午' && result.taoHua.hits.length === 1, '重試結果可正常判定')
  ok(result.taoHua.hits[0].pillar === 'month' && result.taoHua.hits[0].zhi === '酉', '未知時辰時只列月柱命中')

  // 失敗 → 重試 → 成功；重新輸入清舊結果
  let st = initialTaohuaUiState
  st = taohuaUiReducer(st, { type: 'submit_start' })
  ok(st.loading === true, '送出中')
  st = taohuaUiReducer(st, { type: 'submit_fail', message: outNet.message, reason: outNet.reason })
  ok(st.loading === false && st.error === outNet.message && st.result === null && st.lastFailReason === 'network', '失敗保留錯誤、不產生結果')
  st = taohuaUiReducer(st, { type: 'submit_start' })
  ok(st.loading === true && st.error === '' && st.result === null, '重試時清掉舊錯誤')
  st = taohuaUiReducer(st, { type: 'submit_success', result })
  ok(st.loading === false && st.error === '' && st.result === result, '重試成功顯示結果')
  st = taohuaUiReducer(st, { type: 'edit' })
  ok(st.result === null && st.error === '' && st.lastFailReason === null, '重新輸入清掉舊結果')

  for (const raw of ['未找到所选城市，请重新选择', '时区不合法：「X」', '经度不合法', '时间不合法：x']) {
    const msg = taohuaApiError(raw)
    ok(!/[请选时区错误经]/.test(msg) && msg.length > 0, `API 錯誤轉繁體：${raw}`)
  }
}

console.log('—— ⑥ 嚴格模式重複曝光與重複提交 ——')
{
  const once = createOnceGuard()
  ok(once() === true, '第一次曝光放行')
  ok(once() === false && once() === false, '嚴格模式重複 effect 不再曝光')

  let runs = 0
  const gate = createSubmitGate()
  const first = gate.run(async () => {
    runs++
    await new Promise((r) => setTimeout(r, 10))
    return 'a'
  })
  const dup = gate.run(async () => { runs++; return 'b' })
  ok((await dup) === undefined, '進行中重複提交被忽略')
  ok((await first) === 'a' && runs === 1, '重複提交只執行一次')
  ok((await gate.run(async () => { runs++; return 'retry' })) === 'retry' && runs === 2, '結束後可重試')
}

console.log('—— ⑦ 來源代碼、props 白名單與 /api/track ——')
{
  const yt = '?utm_source=youtube&utm_medium=organic_video&utm_campaign=taohua_2027&utm_content=long01'
  const fb = '?utm_source=facebook&utm_medium=organic_social&utm_campaign=taohua_2027&utm_content=post01'
  ok(taohuaSourceCode(yt) === 'long01', 'YouTube 長片來源代碼 long01')
  ok(taohuaSourceCode(fb) === 'post01', 'Facebook 貼文來源代碼 post01')
  for (const bad of [
    '', '?utm_source=youtube&utm_campaign=taohua_2027&utm_content=post01',
    '?utm_source=tiktok&utm_campaign=taohua_2027&utm_content=long01',
    '?utm_source=youtube&utm_campaign=other&utm_content=long01',
    '?year=1990&month=6&day=15&hour=10',
  ]) ok(taohuaSourceCode(bad) === '', `非白名單來源丟棄：${bad || '(empty)'}`)

  assert.deepEqual(
    sanitizeTaohuaProps('taohua_land', { src: 'long01', birthday: '1990-06-15', relationship: 'single', free: 'x' }),
    { src: 'long01' },
  )
  assert.deepEqual(
    sanitizeTaohuaProps('taohua_outbound_click', { dest: 'hemun', src: 'post01', extra: 'x' }),
    { dest: 'hemun', src: 'post01' },
  )
  assert.deepEqual(sanitizeTaohuaProps('taohua_outbound_click', { dest: 'pricing' }), {})
  assert.deepEqual(sanitizeTaohuaProps('taohua_fail', { reason: 'network', birthday: 'x' }), { reason: 'network' })
  assert.deepEqual(sanitizeTaohuaProps('taohua_fail', { reason: 'timeout' }), {})
  assert.deepEqual(sanitizeTaohuaProps('taohua_land', { src: 'https://evil' }), {})
  assert.equal(TAOHUA_EVENTS.length, 5, '僅五類事件')

  const { setServerSupabaseForTest } = await import('../src/lib/supabase.ts')
  const { POST } = await import('../src/app/api/track/route.ts')
  const inserted = []
  setServerSupabaseForTest({
    from(table) {
      if (table !== 'events') throw new Error('unexpected table ' + table)
      return { insert: async (row) => { inserted.push(row); return { error: null } } }
    },
  })
  const post = (body) => POST(new Request('http://localhost/api/track', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }))
  try {
    const r1 = await post({
      name: 'taohua_land', sid: 'sid-taohua-1', path: '/tw/taohua/2027',
      utm: { source: 'youtube', medium: 'organic_video', campaign: 'taohua_2027' },
      props: { src: 'long01', birthday: '1990-06-15', hour: 10, result: 'x' },
    })
    ok(r1.status === 200 && inserted.length === 1, '落地事件可入庫')
    assert.deepEqual(inserted[0].props, { src: 'long01' })
    ok(inserted[0].utm_source === 'youtube' && inserted[0].utm_campaign === 'taohua_2027', '來源歸因落庫')

    await post({ name: 'taohua_outbound_click', sid: 'sid-taohua-1', props: { dest: 'liunian', src: 'post01', rel: 'single', free: 'abc' } })
    assert.deepEqual(inserted.at(-1).props, { dest: 'liunian', src: 'post01' })

    await post({ name: 'taohua_land', sid: 'sid-taohua-1', props: { src: 'https://evil' } })
    assert.deepEqual(inserted.at(-1).props, {})

    await post({ name: 'taohua_fail', sid: 'sid-taohua-1', props: { reason: 'timeout', detail: '1990-06-15' } })
    assert.deepEqual(inserted.at(-1).props, {})

    await post({ name: 'taohua_fail', sid: 'sid-taohua-1', props: { reason: 'http', detail: '1990-06-15' } })
    assert.deepEqual(inserted.at(-1).props, { reason: 'http' })

    await post({ name: 'pay_click', sid: 'sid-taohua-1', props: { sku: 'fatebook', n: 2 } })
    assert.deepEqual(inserted.at(-1).props, { sku: 'fatebook', n: 2 })
  } finally {
    setServerSupabaseForTest(null)
  }
}

console.log('—— ⑧ 頁面文案與下游入口 ——')
{
  const page = readFileSync(new URL('../src/app/tw/taohua/2027/page.tsx', import.meta.url), 'utf8')
  const comp = readFileSync(new URL('../src/components/taohua/Taohua2027.tsx', import.meta.url), 'utf8')
  ok(page.includes("canonical: '/tw/taohua/2027'"), 'canonical 自指')
  ok(page.includes('2027 丁未年，我的桃花在哪裡？'), 'H1 逐字一致')
  ok(page.includes('免費看本命桃花、流年紅鸞天喜與夫妻宮合沖。免登入。'), '副標逐字一致')
  ok(page.includes('查看我的 2027 感情提示'), '首屏按鈕文案一致')
  ok(comp.includes('查看我的 2027 感情提示'), '表單送出按鈕文案一致')
  ok(comp.includes("href: '/tw/liunian?year=2027'") && comp.includes('查看年運報告內容'), '單身入口與文案')
  ok(comp.includes("href: '/tw/hemun'") && comp.includes('了解雙人合婚'), '有對象入口與文案')
  ok(comp.includes("href: '/tw/mingshu'") && comp.includes('了解命書'), '長期關係入口與文案')
  ok(comp.includes('taohua_outbound_click'), '下游入口點擊有埋點')
  ok(!comp.includes('完全無關係'), '不出現「完全無關係」')
  ok(!comp.includes('localStorage') && !comp.includes('sessionStorage'), '感情狀態不持久化')
}

console.log(`\nTAOHUA_2027_PASS（${passed} 項斷言）`)
