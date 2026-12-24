'use client'

// 地理方位结果渲染（生成页与 /reports/[id] 回看页共用）
// 纯展示组件：含离线 SVG 地图、城市卡与 AI 解读；表单相关组件留在页面
import { useMemo, useRef, useState } from 'react'
import { geoMercator, geoPath, geoGraticule10 } from 'd3-geo'
import type { FeatureCollection, Geometry } from 'geojson'
import worldData from '@/data/world-countries.json'
import type { GeoAnalysis, CategoryResult, GeoCityHit, GeoScoreTier } from '@/lib/geo'
import { geoScoreTier } from '@/lib/geo'
import type { GeoAIReport } from '@/lib/aiGeo'
import { isRuleVersion } from '@/lib/reportGate'
import { isReportPaid } from '@/lib/reportAccess'
import { PREVIEW_FREE } from '@/lib/reportPreview'
import { LockedCard, UnlockCta } from '@/components/reports/PreviewLock'
import AskPanel from '@/components/AskPanel'
import type { AnalyzableChart } from '@/lib/analysis'
import { geoAskChart } from '@/lib/askChart'
import { localize } from '@/lib/hant'
import { aiSourceLabel } from '@/lib/aiSourceLabel'
import { pathForLang, type SiteLang } from '@/lib/lang'
import { GEO_PALETTE } from '@/lib/visual-tokens'

export interface GeoResultData {
  geo: GeoAnalysis
  solar: {
    offsetMin: number; zone: string; dstNotice: string | null
  } | null
  ai: GeoAIReport | null
  aiSource: string
  /** ★ 2026-11-09 失败原因（reason code / 细节 / 命中词），展示层按 locale 出三语文案 */
  aiReason?: string | null
  aiReasonDetail?: string | null
  aiHits?: string[] | null
  /** ★ 追问用完整命盘（含 geJu）；旧缓存缺字段时不渲染入口 */
  chart?: AnalyzableChart
  // ★ 门禁（§8.5.1）：未解锁时给 preview 与 skus，已解锁为 null
  locked?: { skus: string[]; preview: string } | null
  /** ★ 试读标记（route 下发；详情页无此字段时按 locked 推断） */
  preview?: { only: boolean; keys: string[] }
}

// ---------- 分数分级（高/中/低 + good/neutral/bad 语义色） ----------
function tierLabel(tier: GeoScoreTier, L: (s: string) => string): string {
  return tier === 'good' ? L('高') : tier === 'bad' ? L('低') : L('中')
}

function scoreTone(tier: GeoScoreTier): string {
  return tier === 'good' ? 'good' : tier === 'bad' ? 'bad' : 'flat'
}

function ScoreBadge({ score, L }: { score: number; L: (s: string) => string }) {
  const tier = geoScoreTier(score)
  return (
    <span className={`hw-badge hw-badge--${scoreTone(tier)}`}>
      {tierLabel(tier, L)} · {score.toFixed(1)}{L('分')}
    </span>
  )
}

function ScoreBar({ score }: { score: number }) {
  const tier = geoScoreTier(score)
  return (
    <span className={`hw-scorebar hw-scorebar--${tier}`} aria-hidden>
      <i style={{ width: `${Math.max(0, Math.min(100, score))}%` }} />
    </span>
  )
}

// ---------- SVG 地图组件（离线渲染，无瓦片请求） ----------
const W = 1000
const H = 480

interface MarkerHit {
  cat: CategoryResult
  city: GeoCityHit
  label: string
  x: number
  y: number
}
interface PopupState {
  x: number
  y: number
  below: boolean
  hit: MarkerHit
}

function PopupCard({ p, onClose, locale }: { p: PopupState; onClose: () => void; locale: SiteLang }) {
  const L = (s: string) => localize(s, locale)
  const { hit, x, y, below } = p
  const c = hit.city
  const cat = hit.cat
  return (
    <div
      className="absolute z-10 w-[230px] rounded-[18px] bg-hw-surface shadow-md border border-gold/15 p-3 text-xs"
      style={{
        left: x,
        top: y,
        transform: `translate(-50%, ${below ? '12px' : 'calc(-100% - 12px)'})`
      }}
    >
      <button onClick={onClose}
        className="absolute top-1 right-2 text-ink-light hover:text-ink-light">×</button>
      <div className="font-bold pr-4" style={{ color: cat.color }}>
        {cat.icon} {L(cat.label)} · {L(c.name)}
      </div>
      <div className="text-ink-light mt-1">
        {L(c.region)}　{L('方位')}{L(c.fangLabel)}（{L('五行')}{L(c.menWx)}{c.menWx !== c.fangWx ? `，${L('卦位')}${L(c.fangWx)}` : ''}）
        {c.diqi ? <>　{L('地气')}{L(c.diqi)}（{L('产品设定')}）</> : ''}
      </div>
      <div className="font-semibold mt-1 flex flex-wrap items-center gap-1.5">
        <span>{L('影响指数')} {c.score.toFixed(1)}</span>
        <ScoreBadge score={c.score} L={L} />
        <span className="font-normal text-ink-light">（{L(c.impact)}）</span>
      </div>
      <div className="text-ink-light mt-1.5 leading-relaxed">{L(c.reasons[0] ?? '')}</div>
    </div>
  )
}

function GeoMap({ geo, locale }: { geo: GeoAnalysis; locale: SiteLang }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [popup, setPopup] = useState<PopupState | null>(null)

  const markers = useMemo<MarkerHit[]>(() => {
    const out: Array<Omit<MarkerHit, 'x' | 'y'>> = []
    geo.categories.forEach((cat) =>
      cat.cities.forEach((city, i) =>
        out.push({ cat, city, label: i === 0 ? cat.icon : city.name.slice(0, 1) })
      )
    )
    // 投影在 paths 阶段完成
    return out as MarkerHit[]
  }, [geo])

  const paths = useMemo(() => {
    const pointsFC: FeatureCollection = {
      type: 'FeatureCollection',
      features: markers.map((m) => ({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates: [m.city.lng, m.city.lat] }
      }))
    }
    // 投影范围按所有命主城市拟合（墨卡托）
    const projection = geoMercator()
    projection.fitExtent([[46, 26], [W - 46, H - 26]], pointsFC)
    const path = geoPath(projection)

    const projected: MarkerHit[] = markers.map((m) => {
      const xy = projection([m.city.lng, m.city.lat])!
      return { ...m, x: xy[0], y: xy[1] }
    })

    let birth: { name: string; x: number; y: number } | null = null
    if (geo.birthplace) {
      // 略偏移，避免与同位置城市标记重叠
      const xy = projection([geo.birthplace.lng, geo.birthplace.lat])!
      birth = { name: geo.birthplace.name, x: xy[0] - 11, y: xy[1] - 10 }
    }

    const countries = worldData as unknown as FeatureCollection<Geometry>
    return {
      sphere: path({ type: 'Sphere' }) || '',
      graticule: path(geoGraticule10()) || '',
      countryPaths: countries.features.map((f) => ({
        d: path(f) || '',
        china: String(f.id) === '156'
      })),
      projected,
      birth
    }
  }, [markers, geo])

  const onMarkerClick = (e: React.MouseEvent, hit: MarkerHit) => {
    const rect = wrapRef.current!.getBoundingClientRect()
    const x = e.clientX - rect.left
    const y = e.clientY - rect.top
    setPopup({ x, y, below: y > rect.height * 0.55, hit })
  }

  return (
    <div ref={wrapRef} className="relative w-full rounded-[var(--r-lg)] overflow-hidden bg-[var(--geo-sea)] border border-hw-line">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block">
        <path d={paths.sphere} fill={GEO_PALETTE.sea} />
        <path d={paths.graticule} fill="none" stroke={GEO_PALETTE.graticule} strokeWidth={0.6} />
        {paths.countryPaths.map((p, i) => (
          <path key={i} d={p.d}
            fill={p.china ? GEO_PALETTE.china : GEO_PALETTE.land}
            stroke={GEO_PALETTE.white} strokeWidth={0.5} />
        ))}
        {paths.projected.map((m, i) => (
          <g key={i} className="cursor-pointer" onClick={(e) => onMarkerClick(e, m)}>
            <circle cx={m.x} cy={m.y} r={9} fill={m.cat.color}
              stroke={GEO_PALETTE.white} strokeWidth={1.5} opacity={0.95} />
            <text x={m.x} y={m.y + 3.5} textAnchor="middle" fontSize={9} fill={GEO_PALETTE.white}>
              {m.label}
            </text>
          </g>
        ))}
        {paths.birth && (
          <g>
            <title>{localize('出生地参照', locale)} · {localize(paths.birth.name, locale)}</title>
            <circle cx={paths.birth.x} cy={paths.birth.y} r={6.5}
              fill={GEO_PALETTE.birth} stroke={GEO_PALETTE.white} strokeWidth={1.5} />
            <text x={paths.birth.x} y={paths.birth.y + 3.2}
              textAnchor="middle" fontSize={8.5} fill={GEO_PALETTE.white}>★</text>
          </g>
        )}
      </svg>
      {popup && <PopupCard p={popup} onClose={() => setPopup(null)} locale={locale} />}
    </div>
  )
}

// ---------- 城市卡片 ----------
function CategorySection({ cat, locale }: { cat: CategoryResult; locale: SiteLang }) {
  const L = (s: string) => localize(s, locale)
  return (
    <div className="hw-c-box hw-c-boxLg">
      <h3 className="mb-3 flex flex-wrap items-baseline gap-2">
        <span className={`hw-cat-badge hw-cat--${cat.key}`}>{cat.icon} {L(cat.label)}</span>
        <span className="text-xs text-ink-light font-normal">
          {L('目标')}{L(cat.targetGod)} · {L(cat.targetWx)}
        </span>
      </h3>
      <div className="space-y-3">
        {cat.notice && cat.cities.length < 6 && (
          <div className="text-sm text-ink/70 bg-gold/5 border border-gold/20 rounded-md p-3">
            {L(cat.notice)}
          </div>
        )}
        {cat.cities.map((c) => (
          <div key={c.name} className="rounded-md border border-gold/15 p-3">
            <div className="flex flex-wrap items-start gap-2">
              <div className="min-w-0">
                <span className="font-bold text-ink">{L(c.name)}</span>
                <span className="text-xs text-ink-light ml-2">{L(c.region)}</span>
              </div>
              <div className="ml-auto flex flex-col items-end gap-1 min-w-[110px]">
                <ScoreBadge score={c.score} L={L} />
                <span className="text-[11px] text-ink-light">{L(c.impact)}</span>
                <ScoreBar score={c.score} />
              </div>
            </div>
            <div className="text-xs text-ink-light mt-1">
              {L('方位')}{L(c.fangLabel)}（{L('五行')}{L(c.menWx)}{c.menWx !== c.fangWx ? `，${L('卦位')}${L(c.fangWx)}` : ''}）{c.diqi ? ` · ${L('地气')}${L(c.diqi)}（${L('产品设定')}）` : ''}
            </div>
            <ul className="mt-2 space-y-1">
              {c.reasons.map((r, i) => (
                <li key={i} className="text-sm text-ink-light flex gap-1.5">
                  <span style={{ color: cat.color }}>·</span>{L(r)}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function GeoResultView({ data, onRegen, regenBusy, locale = 'zh-Hans', reportId }: {
  data: GeoResultData
  /** ★ 规则版兜底时的「重新生成」出口（模块页下传）；回看页无此能力时不传＝不显示 */
  onRegen?: () => void
  regenBusy?: boolean
  /** 繁體樹傳 zh-Hant（UI 文案与规则版正文一并轉繁；AI 全文由 locale 直出） */
  locale?: SiteLang
  /** 报告 id（报告详情页传入；服务端据此校验追问归属） */
  reportId?: string | null
}) {
  const L = (s: string) => localize(s, locale)
  const { geo, solar, ai, aiSource, locked } = data
  const askChart = geoAskChart(data)
  // ★ 付费用户拿到规则版兜底（AI 结果未过合规校验）时，标签旁必须给出口，否则只能要求退款
  const ruleVersion = isRuleVersion(aiSource)
  // ★ 报告级权益（与追问入口同一判定）：免费试读不显示重新生成
  const paid = isReportPaid('geo', data)
  // ★ 试读：地图 + 现居城市 + career 类别免费；其余 4 类别与 8 个 AI 板块锁
  const previewMode = data.preview?.only ?? !!locked
  const freeCats = previewMode
    ? geo.categories.filter(c => PREVIEW_FREE.geo.includes(c.key))
    : geo.categories
  const lockedCats = previewMode
    ? geo.categories.filter(c => !PREVIEW_FREE.geo.includes(c.key))
    : []
  // 地图上的城市点同样只保留免费类别，避免锁定类别的分数/理由从弹窗泄露
  const mapGeo = previewMode ? { ...geo, categories: freeCats } : geo
  return (
    <div className="space-y-6">
      {/* 喜忌摘要 */}
      <div className="hw-c-box hw-c-boxLg">
        <div className="grid md:grid-cols-2 gap-3 text-sm">
          <div>
            <span className="text-ink-light">{L('日主：')}</span>
            <span className="font-medium">{geo.dayMaster}（{L(geo.dayWx)}）· {L(geo.wangShuai)}</span>
          </div>
          <div>
            <span className="text-ink-light">{L('喜用五行：')}</span>
            <span className="text-green-700 font-medium">{geo.favorableWx.map(L).join('、')}</span>
          </div>
          <div>
            <span className="text-ink-light">{L('宜行方位：')}</span>
            <span className="text-green-700">{geo.favorableDirections.map(L).join('、')}</span>
          </div>
          <div>
            <span className="text-ink-light">{L('忌行方位：')}</span>
            <span className="text-red-600">{geo.unfavorableDirections.map(L).join('、')}</span>
          </div>
        </div>
        {solar && (
          <div className="mt-2 pt-2 border-t border-gray-100 text-xs text-ink-light">
            {L('真太阳时')} {solar.offsetMin >= 0 ? '+' : ''}{solar.offsetMin} {L('分钟')}（{solar.zone}）
            {solar.dstNotice && (
              <span className="ml-2 text-ink/70 bg-gold/5 border border-gold/20 rounded px-1.5 py-0.5">
                {L(solar.dstNotice)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* 现居城市影响 */}
      {geo.currentCity && (
        <div className="hw-c-box hw-c-boxLg border-l-4" style={{ borderColor: geo.currentCity.level === '吉' ? GEO_PALETTE.good : geo.currentCity.level === '忌' ? GEO_PALETTE.bad : GEO_PALETTE.caution }}>
          <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
            <h2 className="hw-c-h3">{L('现居城市 ·')} {L(geo.currentCity.name)}</h2>
            <div className="flex items-center gap-1.5 flex-wrap justify-end">
              <span className={`text-[11px] rounded px-2 py-0.5 border ${
                geo.currentCity.level === '吉'
                  ? 'bg-green-50 border-green-200 text-green-700'
                  : geo.currentCity.level === '忌'
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-gold/5 border-gold/20 text-ink/70'
              }`}>{L(geo.currentCity.level)}</span>
              <ScoreBadge score={geo.currentCity.score} L={L} />
              <span className="text-[11px] text-ink-light">
                {L('影响指数')} {geo.currentCity.score} · {L(geo.currentCity.impact)}
              </span>
            </div>
          </div>
          <div className="mb-3 max-w-[220px]">
            <ScoreBar score={geo.currentCity.score} />
          </div>
          <div className="grid md:grid-cols-2 gap-2 text-sm mb-3">
            <div>
              <span className="text-ink-light">{L('主判五行：')}</span>
              {geo.currentCity.primaryWx ? (
                <>
                  <span className="font-medium">{L(geo.currentCity.primaryWx)}</span>
                  <span className="text-[11px] text-ink-light">（{L('来源：')}{L(geo.currentCity.primarySource ?? '')}）</span>
                  <span className="text-ink-light ml-2">{L('与日主关系：')}</span>
                  <span className="font-medium">{L(geo.currentCity.godRelation ?? '')}</span>
                  <span className={`ml-1 ${geo.currentCity.favorable ? 'text-green-700' : 'text-red-600'}`}>
                    （{geo.currentCity.favorable ? L('喜用') : L('忌神')}）
                  </span>
                </>
              ) : <span className="text-ink-light">{L('资料不足，无法判定')}</span>}
            </div>
            <div className="text-ink-light">
              {geo.currentCity.fangWx
                ? <>{L('相对出生地：')}{L(geo.currentCity.fangLabel ?? '')}（{L('约')} {geo.currentCity.distanceKm} {L('公里')}）</>
                : geo.currentCity.center
                  ? L('与出生地同城近距，按中央土论')
                  : L('未提供出生地，不论相对方位')}
            </div>
          </div>
          <div className="text-sm text-ink/70 space-y-1 mb-3">
            {geo.currentCity.effects.map((f, i) => (
              <div key={i} className="flex gap-1.5"><span className="text-sky-400">·</span><span>{L(f)}</span></div>
            ))}
          </div>
          <div className="text-xs bg-gold/5 rounded-[16px] border border-gold/15 p-2.5 space-y-0.5">
            <div className="font-semibold text-ink mb-1">{L('趋避建议')}</div>
            {geo.currentCity.advice.map((a, i) => (
              <div key={i} className="text-ink/80">· {L(a)}</div>
            ))}
          </div>
          <p className="text-[11px] text-ink-light mt-2">
            {L('地气影响是长期渐染的过程，以上为趋势参考；福地福人居，心态与努力为本')}
          </p>
        </div>
      )}

      {/* 地图 */}
      <div className="hw-c-box hw-c-boxLg p-3 md:p-4">
        <h2 className="hw-c-h3">{L('命主方位地图')}</h2>
        <GeoMap geo={mapGeo} locale={locale} />
        <div className="flex flex-wrap gap-3 mt-3 text-xs text-ink-light">
          {freeCats.map((c) => (
            <span key={c.key} className="flex items-center gap-1">
              <span className="w-3 h-3 rounded-full inline-block" style={{ background: c.color }} />
              {L(c.label)}
            </span>
          ))}
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded-full inline-block bg-gray-700" />{L('出生地')}
          </span>
        </div>
      </div>

      {/* 分类图例：五类固定语义色 + 释义（三语一致） */}
      <div className="hw-c-box hw-c-boxLg">
        <h2 className="hw-c-h3">{L('分类图例')}</h2>
        <p className="text-xs text-ink-light mb-3">
          {L('分类表示方位五行对应的取用方向，不代表城市优劣；城市分数按高/中/低分档，并附数值。')}
        </p>
        <div className="hw-geo-legend">
          {geo.categories.map((c) => (
            <div key={c.key} className="hw-geo-legend-item">
              <i className={`hw-cat-dot hw-cat--${c.key}`} aria-hidden />
              <span>
                <b className={`hw-cat--${c.key}`}>{c.icon} {L(c.label)}</b>
                <span className="hw-geo-legend-desc">　{L(c.desc)}</span>
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 城市明细（试读：仅 career 类别全量，其余锁定） */}
      {freeCats.map((cat) => (
        <CategorySection key={cat.key} cat={cat} locale={locale} />
      ))}
      {lockedCats.map((cat) => <LockedCard key={cat.key} title={`${cat.icon} ${L(cat.label)}`} locale={locale} />)}

      {ai && (
        <div className="space-y-4 hw-c-read">
          <h2 className="hw-c-h1">{L('深度解读 ·')} {aiSourceLabel(data, locale)}</h2>
          {/* ★ 规则版兜底出口（2026-10-18 退款事故）：AI 重写全文、覆盖原报告，不额外收费 */}
          {ruleVersion && paid && onRegen && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onRegen}
                disabled={regenBusy}
                className="px-4 py-1.5 rounded-full border border-gold/20 bg-hw-surface text-sm font-medium text-ink hover:border-ink transition disabled:opacity-50"
              >
                {regenBusy ? L('重新生成中...') : L('免费重新生成')}
              </button>
              <span className="text-xs text-ink-light">{L('不额外收费 · AI 将重写全文并覆盖本报告')}</span>
            </div>
          )}
          {([
            ['方位总论', ai.overview],
            ['现居城市影响', ai.currentCity],
            ['财富之城', ai.wealth],
            ['事业之城', ai.career],
            ['贵人之城', ai.patron],
            ['安居之城', ai.home],
            ['才华之城', ai.talent],
            ['迁居开运', ai.advice]
          ] as [string, string][]).filter(([, text]) => text).map(([title, text]) => (
            <div key={title} className="hw-c-box hw-c-boxLg">
              <h3 className="hw-c-h3">{L(title)}</h3>
              <p className="text-sm text-ink/70 leading-relaxed whitespace-pre-line">{L(text)}</p>
            </div>
          ))}
        </div>
      )}

      {/* ★ 试读：8 个 AI 板块只给标题 + 模糊占位（route 未生成、未下发全文） */}
      {previewMode && !ai && (
        <div className="space-y-4 hw-c-read">
          <h2 className="hw-c-h1">{L('深度解读')}</h2>
          {[
            '方位总论', '现居城市影响', '财富之城', '事业之城',
            '贵人之城', '安居之城', '才华之城', '迁居开运'
          ].map(title => <LockedCard key={title} title={L(title)} locale={locale} />)}
        </div>
      )}

      {/* ★ 未解锁：锁定区末尾统一解锁按钮 */}
      {locked && <UnlockCta skus={locked.skus} preview={locked.preview ? L(locked.preview) : undefined} locale={locale} returnTo={pathForLang('/reports', locale)} />}

      {/* AI 追问：入口始终可见，缺盘交给面板提示；提示语引导问题落在方位/城市范围 */}
      <AskPanel
        chart={askChart}
        locale={locale}
        reportId={reportId}
        reportPaid={paid}
        unlockSku="geo"
        hint={L('可就喜用方位、城市选择与现居影响追问；迁居等重大取舍只谈命理倾向，具体决定请结合现实情况。')}
      />
    </div>
  )
}
