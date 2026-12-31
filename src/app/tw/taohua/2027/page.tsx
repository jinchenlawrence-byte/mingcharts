import type { Metadata } from 'next'
import Link from 'next/link'
import Taohua2027 from '@/components/taohua/Taohua2027'
import { TAO_HUA, ZHI_ORDER, hongLuanOf, tianXiOf } from '@/lib/taohuaTables'

// 2027 丁未年桃花查詢（繁體，免費、免登入、無 AI）。
// 影片導流落地頁：/tw/taohua/2027。規則判定在 lib/taohua2027，查表與排盤引擎共用 lib/taohuaTables。

export const metadata: Metadata = {
  title: '2027 丁未年桃花查詢：免費看本命桃花與夫妻宮',
  description:
    '免費輸入生日，看 2027 丁未年桃花：本命咸池桃花、流年紅鸞天喜，以及日支夫妻宮與未的六合、六沖。免登入，年界依立春，時辰不詳也能看已知部分。',
  keywords: ['2027 桃花', '丁未年', '本命桃花', '咸池', '紅鸞', '天喜', '夫妻宮', '午未六合', '丑未六沖'],
  alternates: { canonical: '/tw/taohua/2027' },
}

const TAO_HUA_GROUPS: Array<{ group: keyof typeof TAO_HUA; zhi: string }> = [
  { group: '申子辰', zhi: TAO_HUA['申子辰'] },
  { group: '寅午戌', zhi: TAO_HUA['寅午戌'] },
  { group: '巳酉丑', zhi: TAO_HUA['巳酉丑'] },
  { group: '亥卯未', zhi: TAO_HUA['亥卯未'] },
]

const STAR_ROWS = ZHI_ORDER.map((zhi) => {
  const hong = hongLuanOf(zhi)
  const tian = tianXiOf(zhi)
  const hit = hong === '未' ? '紅鸞逢未' : tian === '未' ? '天喜逢未' : '未逢未'
  return { zhi, hong: hong ?? '—', tian: tian ?? '—', hit }
})

export default function HantTaohua2027Page() {
  return (
    <div className="hw-wrap hw-c-pg">
      <Link href="/tw" className="hw-c-back">‹ 回首頁</Link>

      <header className="mt-2 mb-6">
        <p className="text-xs text-ink-light mb-1">2027 丁未年 · 免費桃花查詢</p>
        <h1 className="hw-c-h1">2027 丁未年，我的桃花在哪裡？</h1>
        <p className="hw-c-lede">
          免費看本命桃花、流年紅鸞天喜與夫妻宮合沖。免登入。
        </p>
        <div className="flex flex-wrap items-center gap-3 mt-4">
          <a href="#taohua-form" className="hw-c-btnBig">查看我的 2027 感情提示</a>
          <span className="text-xs text-ink-light">規則引擎計算 · 無 AI · 不排生肖榜</span>
        </div>
      </header>

      <Taohua2027 />

      <section className="hw-c-box mb-6">
        <h2 className="hw-c-secTitle">2027 桃花怎麼看？先分清三件事</h2>
        <ol className="text-sm text-ink-light space-y-2 list-decimal pl-5">
          <li><b className="text-ink">本命桃花（咸池）</b>：以你的年支、日支各查一次三合局，看四柱中有沒有帶到桃花位。這是本命特質，不是 2027 流年命中。</li>
          <li><b className="text-ink">流年紅鸞、天喜</b>：只按出生年支查，再比對 2027 流年地支「未」。年支申逢紅鸞、年支寅逢天喜，兩顆不會同時命中。</li>
          <li><b className="text-ink">夫妻宮</b>：只看日柱下面的日支與流年「未」的六合、六沖，不看生肖年支，也不延伸三合、刑、害、夫妻星、大運或逐月預測。</li>
        </ol>
      </section>

      <section className="hw-c-box mb-6">
        <h2 className="hw-c-secTitle">本命桃花（咸池）查法</h2>
        <p className="text-sm text-ink-light mb-3">
          口訣：申子辰在酉，寅午戌在卯，巳酉丑在午，亥卯未在子。年支、日支各起一次，命柱中見該字即算命中。
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-left border-b border-hw-line">
                <th className="py-2 pr-3 font-bold">三合局（年支或日支）</th>
                <th className="py-2 font-bold">桃花位</th>
              </tr>
            </thead>
            <tbody>
              {TAO_HUA_GROUPS.map((row) => (
                <tr key={row.group} className="border-b border-hw-line/60">
                  <td className="py-2 pr-3">{row.group}</td>
                  <td className="py-2 font-bold">{row.zhi}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-ink-light mt-3">
          四桃花位為子、午、卯、酉；未不在四桃花之列，所以不能把 2027 的未當成流年咸池。未見咸池時只代表已知命柱沒有，不能判定有沒有姻緣。
        </p>
      </section>

      <section className="hw-c-box mb-6">
        <h2 className="hw-c-secTitle">流年紅鸞、天喜對照表</h2>
        <p className="text-sm text-ink-light mb-3">
          以出生年支查紅鸞、天喜落點，再比對 2027 丁未年的流年地支「未」。只有年支申、寅會在今年逢到未。
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="text-left border-b border-hw-line">
                <th className="py-2 pr-3 font-bold">年支</th>
                <th className="py-2 pr-3 font-bold">紅鸞</th>
                <th className="py-2 pr-3 font-bold">天喜</th>
                <th className="py-2 font-bold">2027 未年</th>
              </tr>
            </thead>
            <tbody>
              {STAR_ROWS.map((row) => (
                <tr key={row.zhi} className="border-b border-hw-line/60">
                  <td className="py-2 pr-3 font-bold">{row.zhi}</td>
                  <td className="py-2 pr-3">{row.hong}</td>
                  <td className="py-2 pr-3">{row.tian}</td>
                  <td className="py-2">{row.hit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-ink-light mt-3">
          紅鸞與天喜是傳統民俗說法，不作生肖排名；紅鸞與天喜不會同時落在未。表格中的紅鸞、天喜口訣與站內排盤引擎共用同一份查表。
        </p>
      </section>

      <section className="hw-c-box mb-6">
        <h2 className="hw-c-secTitle">夫妻宮只看日支：午六合、丑六沖</h2>
        <ul className="text-sm text-ink-light space-y-2">
          <li><b className="text-ink">日支午</b>：午未六合。合代表生活多了交集；合不保證結婚，也不代表一定往好的方向走。</li>
          <li><b className="text-ink">日支丑</b>：丑未六沖。沖代表原來那套相處方式可能需要調整；沖不判分手。</li>
          <li><b className="text-ink">其他日支</b>：未見六合或六沖。只比較日支與未的六合、六沖，不延伸三合、刑、害，也不代表今年沒有感情機會。</li>
        </ul>
        <p className="text-sm text-ink-light mt-3">
          屬馬跟日支是午，差在哪裡？屬馬是年支午，夫妻宮看的是日柱下面的日支。年支午只影響紅鸞、天喜與本命桃花的年支查法，不會讓夫妻宮變成午；只有日支午才與流年未六合。
        </p>
      </section>

      <section className="hw-c-box mb-6">
        <h2 className="hw-c-secTitle">時間邊界與已知限制</h2>
        <ul className="text-sm text-ink-light space-y-2">
          <li>年界依立春換年：2027 立春為 2 月 4 日，流年丁未自 2027 立春起至 2028 立春前；不按農曆初一或國曆年份直接算生肖。</li>
          <li>日柱採晚子時（23:00 起換日）。若時辰不詳，系統以當日正午推算日柱，並明確標出年界、日界可能影響的項目。</li>
          <li>時辰不詳時，時柱不列入本命桃花判斷；已知命柱未見咸池，不代表時柱一定沒有。</li>
          <li>本頁只回答本命桃花、流年紅鸞天喜與日支夫妻宮六合六沖，不計算脫單率、不排生肖榜，也不預測對象身分或時間。</li>
        </ul>
      </section>

      <p className="hw-alert hw-alert--note">
        本頁為傳統文化解讀，僅供參考娛樂，不代替個人判斷，也不構成任何決策建議。命盤由規則引擎確定性計算，不含 AI 推斷。
      </p>

      <p className="text-center text-xs text-ink-light mt-4">
        <Link href="/tw/liunian/2027" className="hw-c-link">看 2027 丁未年運勢總覽 →</Link>
        <span className="mx-2">·</span>
        <Link href="/tw" className="hw-c-link">回首頁</Link>
      </p>
    </div>
  )
}
