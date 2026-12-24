// 对比度与可读性闸门（2026-11-05）
// 零依赖、离线、确定性：解析 src/app/globals.css 的 :root 令牌，按 WCAG 2.x 相对亮度算实际色对。
// 同时守护「令牌映射 / 低对比写法 / 英文正文行宽」三类回归，任一失败 exit 1，接进 npm run verify。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CSS_PATH = path.join(ROOT, 'src', 'app', 'globals.css')

const failures = []
const notes = []

function readTokens(css, startMarker) {
  const start = css.indexOf(startMarker)
  if (start < 0) throw new Error(`missing ${startMarker} in globals.css`)
  const end = css.indexOf('}', start)
  const block = css.slice(start, end)
  const tokens = {}
  for (const m of block.matchAll(/--([\w-]+):\s*([^;]+);/g)) tokens[m[1]] = m[2].trim()
  return tokens
}

function resolveColor(name, tokens, depth = 0) {
  if (depth > 8) return null
  const raw = tokens[name]
  if (!raw) return null
  const varMatch = raw.match(/^var\(--([\w-]+)\)$/)
  if (varMatch) return resolveColor(varMatch[1], tokens, depth + 1)
  if (/^#[0-9a-fA-F]{3,6}$/.test(raw)) return raw
  return null
}

function hexToRgb(hex) {
  let s = hex.replace('#', '')
  if (s.length === 3) s = s.split('').map((c) => c + c).join('')
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)]
}

function luminance(rgb) {
  const lin = (c) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const [r, g, b] = rgb.map(lin)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(fg, bg) {
  const a = luminance(hexToRgb(fg))
  const b = luminance(hexToRgb(bg))
  const hi = Math.max(a, b)
  const lo = Math.min(a, b)
  return (hi + 0.05) / (lo + 0.05)
}

function blend(fg, bg, alpha) {
  const f = hexToRgb(fg)
  const b = hexToRgb(bg)
  const mix = f.map((c, i) => Math.round(alpha * c + (1 - alpha) * b[i]))
  return '#' + mix.map((c) => c.toString(16).padStart(2, '0')).join('')
}

const css = fs.readFileSync(CSS_PATH, 'utf8')
const light = readTokens(css, ':root')
const themeInlineStart = css.indexOf('@theme inline')
if (themeInlineStart < 0) throw new Error('missing @theme inline in globals.css')
const themeInline = css.slice(themeInlineStart, css.indexOf('}', themeInlineStart))

// ── 1. 令牌映射：四个语义深色文字必须能从 Tailwind 取到 ──
const REQUIRED_THEME = [
  ['--color-danger-ink', '--danger-ink'],
  ['--color-warn-ink', '--warn-ink'],
  ['--color-info-ink', '--info-ink'],
  ['--color-ok-ink', '--ok-ink'],
]
for (const [alias, source] of REQUIRED_THEME) {
  const re = new RegExp(`${alias}:\\s*var\\(${source}\\)`)
  if (!re.test(themeInline)) failures.push(`@theme inline 缺少映射：${alias}: var(${source})`)
  if (!light[source.replace('--', '')]) failures.push(`:root 缺少令牌：${source}`)
}

// ── 2. 实际落地色对的 WCAG 校验（正常字号阈值 4.5:1）──
const PAIRS = [
  ['正文 ink / 宣纸 paper', '--color-ink', '--color-paper', 4.5],
  ['正文 ink / 卡片白 surface', '--color-ink', '--hw-surface', 4.5],
  ['辅助 ink-light / 宣纸 paper', '--color-ink-light', '--color-paper', 4.5],
  ['辅助 ink-light / 卡片白 surface', '--color-ink-light', '--hw-surface', 4.5],
  ['辅助 ink-light / 深纸 paper-dark', '--color-ink-light', '--color-paper-dark', 4.5],
  ['弱化 hw-mute / 卡片白 surface', '--hw-mute', '--hw-surface', 4.5],
  ['弱化 hw-mute / 宣纸 paper', '--hw-mute', '--color-paper', 4.5],
  ['错误 danger-ink / 宣纸 paper', '--danger-ink', '--color-paper', 4.5],
  ['错误 danger-ink / 卡片白 surface', '--danger-ink', '--hw-surface', 4.5],
  ['错误 danger-ink / 告警底 danger-bg', '--danger-ink', '--danger-bg', 4.5],
  ['警示 warn-ink / 警示底 warn-bg', '--warn-ink', '--warn-bg', 4.5],
  ['信息 info-ink / 信息底 info-bg', '--info-ink', '--info-bg', 4.5],
  ['完成 ok-ink / 完成底 okBg', '--ok-ink', '--hw-okBg', 4.5],
]

const width = Math.max(...PAIRS.map(([name]) => name.length), ...REQUIRED_THEME.map(([a]) => a.length))
let checked = 0
for (const [name, fgName, bgName, min] of PAIRS) {
  const fg = resolveColor(fgName.replace('--', ''), light)
  const bg = resolveColor(bgName.replace('--', ''), light)
  if (!fg || !bg) {
    failures.push(`${name}: 令牌无法解析为色值（${fgName} / ${bgName}）`)
    continue
  }
  const ratio = contrast(fg, bg)
  const ok = ratio >= min
  checked++
  console.log(`${name.padEnd(width)}  ${fg} on ${bg}  ${ratio.toFixed(2)}:1  ${ok ? 'PASS' : 'FAIL'} (need ${min}:1)`)
  if (!ok) failures.push(`${name}: ${ratio.toFixed(2)}:1 < ${min}:1`)
}

// ── 2b. 报告页主题（.hw-report-theme 只做语义色校准，底色继承 :root）──
function readRuleBlock(source, selector, from = 0) {
  const start = source.indexOf(selector, from)
  if (start < 0) return null
  const open = source.indexOf('{', start)
  const close = source.indexOf('}', open)
  const block = source.slice(open, close)
  const tokens = {}
  for (const m of block.matchAll(/--([\w-]+):\s*([^;]+);/g)) tokens[m[1]] = m[2].trim()
  return { tokens, index: start }
}

const reportLightRule = readRuleBlock(css, '.hw-report-theme {')
if (!reportLightRule) failures.push('globals.css 缺少 .hw-report-theme（报告页主题）')
// 2026-11-09 方案 B：报告页不再自带宣纸底色与暗色覆盖，底色/卡片面回落到 :root
// 同一套令牌（--hw-bg / --hw-surface），这里只需按「:root + 报告页语义色」合并计算。
const reportDarkRule = null

const REPORT_PAIRS = [
  ['报告正文 ink / 页面底', '--color-ink', '--hw-bg'],
  ['报告正文 ink / 卡片面', '--color-ink', '--hw-surface'],
  ['报告次要 ink-light / 页面底', '--color-ink-light', '--hw-bg'],
  ['报告次要 ink-light / 卡片面', '--color-ink-light', '--hw-surface'],
  ['朱砂强调 / 卡片面', '--color-cinnabar', '--hw-surface'],
  ['五行木 / 卡片面', '--hw-woodInk', '--hw-surface'],
  ['五行火 / 卡片面', '--hw-fireInk', '--hw-surface'],
  ['五行土 / 卡片面', '--hw-earthInk', '--hw-surface'],
  ['五行金 / 卡片面', '--hw-metalInk', '--hw-surface'],
  ['五行水 / 卡片面', '--hw-water', '--hw-surface'],
  ['吉徽章 / 吉底', '--hw-woodInk', '--hw-okBg'],
  ['平徽章 / 中性底', '--hw-mute', '--hw-tile'],
  ['忌徽章 / 忌底', '--danger-ink', '--danger-bg'],
  ['分类财富 / 卡片面', '--hw-cat-wealth', '--hw-surface'],
  ['分类事业 / 卡片面', '--hw-cat-career', '--hw-surface'],
  ['分类贵人 / 卡片面', '--hw-cat-patron', '--hw-surface'],
  ['分类安居 / 卡片面', '--hw-cat-home', '--hw-surface'],
  ['分类才华 / 卡片面', '--hw-cat-talent', '--hw-surface'],
]

for (const [mode, rule] of [['亮色', reportLightRule], ['暗色', reportDarkRule]]) {
  if (!rule) continue
  const merged = { ...light, ...rule.tokens }
  for (const [name, fgName, bgName] of REPORT_PAIRS) {
    const fg = resolveColor(fgName.replace('--', ''), merged)
    const bg = resolveColor(bgName.replace('--', ''), merged)
    if (!fg || !bg) {
      failures.push(`[${mode}] ${name}: 令牌无法解析为色值（${fgName} / ${bgName}）`)
      continue
    }
    const ratio = contrast(fg, bg)
    checked++
    const ok = ratio >= 4.5
    console.log(`[${mode}] ${name.padEnd(width)}  ${fg} on ${bg}  ${ratio.toFixed(2)}:1  ${ok ? 'PASS' : 'FAIL'} (need 4.5:1)`)
    if (!ok) failures.push(`[${mode}] ${name}: ${ratio.toFixed(2)}:1 < 4.5:1`)
  }
}


// ── 2b. 暗色主题（prefers-color-scheme: dark）：text-ink 系列色对必须同样 ≥4.5 ──
// ★ 2026-11-09：此前暗色令牌完全没进色对校验，暗色下墨色/卡片面可能同亮 → 白字压白卡也测不出来。
function readDarkTokens(source) {
  const mediaStart = source.indexOf('@media (prefers-color-scheme: dark)')
  if (mediaStart < 0) return null
  const rootStart = source.indexOf(':root', mediaStart)
  if (rootStart < 0) return null
  const open = source.indexOf('{', rootStart)
  let depth = 0
  let end = -1
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++
    else if (source[i] === '}') {
      depth--
      if (depth === 0) { end = i; break }
    }
  }
  if (end < 0) return null
  const tokens = {}
  for (const m of source.slice(open, end).matchAll(/--([\w-]+):\s*([^;]+);/g)) tokens[m[1]] = m[2].trim()
  return tokens
}

const darkTokens = readDarkTokens(css)
if (!darkTokens) {
  failures.push('globals.css 缺少 @media (prefers-color-scheme: dark) 的 :root 暗色令牌')
} else {
  // 暗色必须真的覆盖页面底/卡片面/墨色，否则令牌回落到亮色值（等于没做暗色）
  for (const required of ['hw-bg', 'hw-surface', 'hw-ink', 'hw-mute', 'color-ink', 'color-ink-light']) {
    if (!darkTokens[required]) failures.push(`暗色主题缺少 --${required} 覆盖（暗色下会落回亮色令牌）`)
  }
  const mergedDark = { ...light, ...darkTokens }
  const DARK_PAIRS = [
    ['暗色 正文 ink / 页面底', '--color-ink', '--hw-bg'],
    ['暗色 正文 ink / 卡片面', '--color-ink', '--hw-surface'],
    ['暗色 辅助 ink-light / 页面底', '--color-ink-light', '--hw-bg'],
    ['暗色 辅助 ink-light / 卡片面', '--color-ink-light', '--hw-surface'],
    ['暗色 弱化 hw-mute / 卡片面', '--hw-mute', '--hw-surface'],
    ['暗色 正文 hw-ink / 卡片面', '--hw-ink', '--hw-surface'],
  ]
  for (const [name, fgName, bgName] of DARK_PAIRS) {
    const fg = resolveColor(fgName.replace('--', ''), mergedDark)
    const bg = resolveColor(bgName.replace('--', ''), mergedDark)
    if (!fg || !bg) {
      failures.push(`${name}: 令牌无法解析为色值（${fgName} / ${bgName}）`)
      continue
    }
    const ratio = contrast(fg, bg)
    checked++
    const ok = ratio >= 4.5
    console.log(`${name.padEnd(width)}  ${fg} on ${bg}  ${ratio.toFixed(2)}:1  ${ok ? 'PASS' : 'FAIL'} (need 4.5:1)`)
    if (!ok) failures.push(`${name}: ${ratio.toFixed(2)}:1 < 4.5:1`)
  }
}


const baselines = [
  ['改前 ink-light@60% / 宣纸 paper', '--color-ink-light', '--color-paper'],
  ['改前 ink-light@60% / 卡片白 surface', '--color-ink-light', '--hw-surface'],
]
for (const [name, fgName, bgName] of baselines) {
  const fg = resolveColor(fgName.replace('--', ''), light)
  const bg = resolveColor(bgName.replace('--', ''), light)
  const mixed = blend(fg, bg, 0.6)
  const ratio = contrast(mixed, bg)
  notes.push(`${name}: ${mixed} on ${bg} = ${ratio.toFixed(2)}:1`)
}

// ── 2c. 每日日签五行配色：5 个五行 × 明暗两套主题，全部 ≥4.5 ──
// 色板唯一来源是 src/lib/dailyElement.ts；tint 必须落在 8–10%（浅）/14%（深）附近，
// 字色由 inkOn() 按背景实际亮度选择——这里用同一条判据复算，避免「跳过暗色主题」。
const DAILY_ELEMENT_PATH = path.join(ROOT, 'src', 'lib', 'visual-tokens.ts')
const dailyElementSrc = fs.readFileSync(DAILY_ELEMENT_PATH, 'utf8')
const PALETTE_RE =
  /(wood|fire|earth|metal|water):\s*\{\s*bar:\s*'(#[0-9a-fA-F]{6})',\s*tint:\s*'(#[0-9a-fA-F]{6})',\s*tintDark:\s*'(#[0-9a-fA-F]{6})'\s*\}/g
const ELEMENTS = ['wood', 'fire', 'earth', 'metal', 'water']
const palette = {}
for (const m of dailyElementSrc.matchAll(PALETTE_RE)) {
  palette[m[1]] = { bar: m[2], tint: m[3], tintDark: m[4] }
}
const missing = ELEMENTS.filter((e) => !palette[e])
if (missing.length) failures.push(`日签五行色板缺项：${missing.join(', ')}`)

const inkOnFor = (bg) => (luminance(hexToRgb(bg)) > 0.5 ? '#1b1838' : '#ffffff')
const DARK_SURFACE = '#1a1a2e'
for (const el of ELEMENTS) {
  const p = palette[el]
  if (!p) continue
  const maxDelta = (a, b) => Math.max(...hexToRgb(a).map((c, i) => Math.abs(c - hexToRgb(b)[i])))
  // 浅底 = 元素色 9% 叠白
  const lightMix = blend(p.bar, '#ffffff', 0.09)
  if (maxDelta(lightMix, p.tint) > 3) {
    failures.push(`日签${el} 浅底 ${p.tint} 与「${p.bar} 9% 叠白」${lightMix} 偏差过大（应在 8–10%）`)
  }
  // 深底 = 元素色 14% 叠暗面
  const darkMix = blend(p.bar, DARK_SURFACE, 0.14)
  if (maxDelta(darkMix, p.tintDark) > 3) {
    failures.push(`日签${el} 深底 ${p.tintDark} 与「${p.bar} 14% 叠 ${DARK_SURFACE}」${darkMix} 偏差过大`)
  }
  // 色带必须复用 :root 的 --hw-<el>，不得另造色
  const token = resolveColor(`hw-${el}`, light)
  if (!token || token.toLowerCase() !== p.bar.toLowerCase()) {
    failures.push(`日签${el} 色带 ${p.bar} 与 --hw-${el}（${token || '缺失'}）不一致`)
  }
  for (const [mode, bg] of [['亮色', p.tint], ['暗色', p.tintDark]]) {
    const fg = inkOnFor(bg)
    const ratio = contrast(fg, bg)
    checked++
    const ok = ratio >= 4.5
    console.log(`[日签·${mode}] ${el.padEnd(6)} ${fg} on ${bg}  ${ratio.toFixed(2)}:1  ${ok ? 'PASS' : 'FAIL'} (need 4.5:1)`)
    if (!ok) failures.push(`日签·${mode} ${el}: ${ratio.toFixed(2)}:1 < 4.5:1`)
  }
}

// ── 2d. hw-* 五行色块类：底色 × 字色（亮/暗两套）+「链接形态必须并列」──
// ★ 2026-12-22（用户实测：暗色首页「運」「方」两卡字与底色几乎同亮，1.18:1）：
//   根因不在色值，而在层叠 —— `.hw-page a { color: inherit }`(0,1,1) 压过
//   `.hw-metal { color: #1b1838 }`(0,1,0)，字色退回 `--hw-ink`：亮色下恰好是深色所以看不出来，
//   暗色下变成 #ececf6 浅色 → 白字压浅灰卡。旧的两道闸门都漏：
//   check-contrast 只校验「令牌对」，check-hardcoded-contrast 只扫 tsx 里的 Tailwind 固定色板；
//   而这里的底色在 CSS 单类里、字色是硬编码、失效点又是 CSS 层叠，两边都不在面上。
//   本节补上：解析 globals.css 中「同时给 background 与 color」的五行色块类，
//   ① 按亮/暗两套令牌复算实际比值 ≥4.5；
//   ② 该类一旦被 <a> 承载（含 `hw-${...}` 动态拼类），选择器里必须并列 `.hw-page a.<类>`
//      且字色与类本身一致 —— 否则继承色会静默覆盖，肉眼只在暗色下暴露。
function resolveAny(raw, tokens) {
  const v = raw.trim()
  const m = v.match(/^var\(--([\w-]+)\)$/)
  return m ? resolveColor(m[1], tokens) : /^#[0-9a-fA-F]{3,6}$/.test(v) ? v : null
}

{
  const cssNoComment = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const blocks = [...cssNoComment.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selectors: m[1].split(',').map((s) => s.trim()).filter(Boolean),
    body: m[2],
  }))
  const paletteClasses = new Map() // name → { bg, fg, anchorFgs: string[] }
  for (const { selectors, body } of blocks) {
    const bgRaw = body.match(/(?:^|;|\s)background:\s*([^;]+);/)?.[1]?.trim()
    const fgRaw = body.match(/(?:^|;|\s)color:\s*([^;]+);/)?.[1]?.trim()
    if (!fgRaw) continue
    const name = bgRaw?.match(/^var\(--hw-([a-z]+)\)$/)?.[1]
    if (!name) continue
    if (!paletteClasses.has(name)) paletteClasses.set(name, { bg: bgRaw, fg: null, anchorFgs: [] })
    const entry = paletteClasses.get(name)
    if (selectors.includes(`.hw-${name}`)) entry.fg ??= fgRaw
    if (selectors.includes(`.hw-page a.hw-${name}`)) entry.anchorFgs.push(fgRaw)
  }
  // 只认「类名 == 令牌名」的色块类（.hw-wood → --hw-wood）；其余只是借用背景令牌的普通类，跳过
  for (const [name, entry] of [...paletteClasses]) {
    if (!entry.fg) paletteClasses.delete(name)
  }

  // 该类是否被 <a> 承载：显式写在 <a>/<Link> 行上，或用 `hw-${...}` 动态拼（无法静态判定具体值 → 全量要求）
  const tsxFiles = walk(path.join(ROOT, 'src'))
  let dynamicOnAnchor = false
  const explicitOnAnchor = new Set()
  for (const file of tsxFiles) {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const isAnchor = /<(a|Link)\b/.test(line)
      if (isAnchor && /hw-\$\{/.test(line)) dynamicOnAnchor = true
      if (!isAnchor) continue
      for (const m of line.matchAll(/hw-(wood|fire|earth|metal|water)\b/g)) explicitOnAnchor.add(m[1])
    }
  }

  const mergedLight = { ...light }
  const mergedDark = { ...light, ...(darkTokens || {}) }
  for (const [name, entry] of paletteClasses) {
    const bgLight = resolveColor(`hw-${name}`, mergedLight)
    const bgDark = resolveColor(`hw-${name}`, mergedDark)
    const fg = entry.fg ? resolveAny(entry.fg, mergedLight) : null
    if (!bgLight || !bgDark || !fg) {
      failures.push(`[色块 ${name}] 无法解析底色/字色（bg=${bgLight || '?'} / fg=${entry.fg || '?'}）`)
      continue
    }
    for (const [mode, bg] of [['亮色', bgLight], ['暗色', bgDark]]) {
      const ratio = contrast(fg, bg)
      checked++
      const ok = ratio >= 4.5
      console.log(`[色块 ${name}·${mode}] ${fg} on ${bg}  ${ratio.toFixed(2)}:1  ${ok ? 'PASS' : 'FAIL'} (need 4.5:1)`)
      if (!ok) failures.push(`[色块 ${name}·${mode}] ${ratio.toFixed(2)}:1 < 4.5:1`)
    }
    if (!(dynamicOnAnchor || explicitOnAnchor.has(name))) continue
    if (!entry.anchorFgs.length) {
      failures.push(
        `.hw-${name} 被 <a> 承载却缺 \`.hw-page a.hw-${name}\`：.hw-page a{color:inherit} 会静默吞掉字色（暗色下字与底色同亮）`,
      )
      continue
    }
    for (const raw of entry.anchorFgs) {
      const anchorFg = resolveAny(raw, mergedLight)
      if (!anchorFg || anchorFg.toLowerCase() !== fg.toLowerCase()) {
        failures.push(`.hw-${name} 的链接形态字色 ${raw}（${anchorFg || '无法解析'}）与类本身 ${fg} 不一致`)
      }
    }
  }
  console.log(`色块类（底色×字色·亮暗）: ${paletteClasses.size} 个`)
}


// ── 2e. 选中/激活态（aria-pressed / aria-selected / :checked）：底色×字色必须成对且 ≥4.5 ──
// ★ 2026-12-24（用户实测：/tw/liunian「目標流年」选中项浅底白字，几乎不可读）：
//   选中态写死 `background: var(--hw-ink); color: #fff` —— 亮色下 --hw-ink 是深墨，看着正常；
//   暗色下 --hw-ink 翻成 #ececf6 浅色，字仍是白，实测约 1.1:1。
//   2 节只算「令牌 × 令牌」的固定色对，`var(--hw-ink) + #fff` 这种「令牌底 + 字面色」不在面上。
//   这里按选择器抓所有「同时给 background 与 color」的选中态规则，亮/暗两套令牌各算一次。
{
  const cssNoComment = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const SEL_RE = /\[aria-(?:pressed|selected)='true'\]|:checked\s*\+\s*span/
  const mergedLight = { ...light }
  const mergedDark = { ...light, ...(darkTokens || {}) }
  const resolveRaw = (raw, tokens) => {
    const v = String(raw).trim()
    const varMatch = v.match(/^var\(--([\w-]+)\)$/)
    if (varMatch) return resolveColor(varMatch[1], tokens)
    return /^#[0-9a-fA-F]{3,6}$/.test(v) ? v : null
  }
  let selRules = 0
  for (const m of cssNoComment.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim().replace(/\s+/g, ' ')
    if (!SEL_RE.test(selector)) continue
    const body = m[2]
    const bgRaw = body.match(/(?:^|;|\s)background:\s*([^;]+);/)?.[1]?.trim()
    const fgRaw = body.match(/(?:^|;|\s)color:\s*([^;]+);/)?.[1]?.trim()
    // 只描边/阴影的激活态（.hw-pillar）没有字面组合，不在本判据内
    if (!bgRaw || !fgRaw) continue
    selRules++
    for (const [mode, tokens] of [['亮色', mergedLight], ['暗色', mergedDark]]) {
      const bg = resolveRaw(bgRaw, tokens)
      const fg = resolveRaw(fgRaw, tokens)
      if (!bg || !fg) {
        failures.push(`[选中态 ${mode}] ${selector}: 底色/字色无法解析（${bgRaw} / ${fgRaw}）`)
        continue
      }
      const ratio = contrast(fg, bg)
      checked++
      const ok = ratio >= 4.5
      console.log(`[选中态 ${mode}] ${selector}`)
      console.log(`    ${fg} on ${bg}  ${ratio.toFixed(2)}:1  ${ok ? 'PASS' : 'FAIL'} (need 4.5:1)`)
      if (!ok) failures.push(`[选中态 ${mode}] ${selector}: ${ratio.toFixed(2)}:1 < 4.5:1`)
      // 选中态还得「看得出来」：底色与相邻面（卡片面 / 页面底）≥3:1（WCAG 1.4.11 非文本对比）
      for (const [surfaceName, surfaceToken] of [['卡片面', 'hw-surface'], ['页面底', 'hw-bg']]) {
        const surface = resolveColor(surfaceToken, tokens)
        if (!surface) continue
        const bgRatio = contrast(bg, surface)
        const bgOk = bgRatio >= 3
        console.log(`    选中底色 vs ${surfaceName} ${surface}  ${bgRatio.toFixed(2)}:1  ${bgOk ? 'PASS' : 'FAIL'} (need 3:1)`)
        if (!bgOk) failures.push(`[选中态 ${mode}] ${selector}: 选中底色 ${bg} vs ${surfaceName} ${surface} = ${bgRatio.toFixed(2)}:1 < 3:1（选中与未选中不可辨）`)
      }
    }
  }
  if (!selRules) failures.push('未找到任何「选中态」规则（判定选择器失效，护栏形同虚设）')
  console.log(`选中态规则（底色×字色·亮暗）: ${selRules} 条`)
}

// ── 3. 源码扫描：低对比写法与错误正文色不得回潮 ──
function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (/\.(tsx|ts)$/.test(entry.name)) out.push(full)
  }
  return out
}

const sourceFiles = walk(path.join(ROOT, 'src'))
for (const file of sourceFiles) {
  const rel = path.relative(ROOT, file).replaceAll('\\', '/')
  const text = fs.readFileSync(file, 'utf8')
  if (/text-ink-light\/\d+/.test(text)) {
    failures.push(`${rel}: 仍存在低对比写法 text-ink-light/<opacity>（实测 1.9–3.4:1，需 ≥4.5:1，改用 text-ink-light）`)
  }
  if (/text-hw-fire(?!-)/.test(text)) {
    failures.push(`${rel}: 仍用 text-hw-fire 作 2.80:1 的正文/错误文字色，应改用 text-danger-ink`)
  }
}

// ── 3b. text-ink/<opacity>：按实际底色复算，任一面 <4.5 即失败 ──
// ★ 2026-11-09：此前只扫 text-ink-light/<opacity>，text-ink/40–60 这类写法
//   （181 处分档、其中 42 处低于 4.5:1）长期无人拦。这里从源码枚举**实际出现的所有档位**，
//   逐个按 :root / 暗色令牌的页面底与卡片面计算，不写死白名单——新增档位自动纳入。
{
  const darkMerged = { ...light, ...(darkTokens || {}) }
  const inkLight = resolveColor('color-ink', light)
  const inkDark = resolveColor('color-ink', darkMerged)
  const SURFACES = [
    ['亮色页面底', inkLight, resolveColor('hw-bg', light)],
    ['亮色卡片面', inkLight, resolveColor('hw-surface', light)],
    ['亮色宣纸底', inkLight, resolveColor('color-paper', light)],
    ['暗色页面底', inkDark, resolveColor('hw-bg', darkMerged)],
    ['暗色卡片面', inkDark, resolveColor('hw-surface', darkMerged)],
  ].filter(([, fg, bg]) => fg && bg)

  const tiers = new Map()
  for (const file of sourceFiles) {
    const rel = path.relative(ROOT, file).replaceAll('\\', '/')
    fs.readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .forEach((line, i) => {
        for (const m of line.matchAll(/text-ink\/(\d{1,3})(?![\d])/g)) {
          const n = Number(m[1])
          if (!tiers.has(n)) tiers.set(n, [])
          tiers.get(n).push(`${rel}:${i + 1}`)
        }
      })
  }

  let tierHits = 0
  for (const [n, hits] of [...tiers].sort((a, b) => a[0] - b[0])) {
    tierHits += hits.length
    if (n <= 0 || n > 100) {
      failures.push(`text-ink/${n}: 非法透明度档位（${hits.slice(0, 3).join(', ')}）`)
      continue
    }
    let worst = null
    for (const [name, fg, bg] of SURFACES) {
      const ratio = contrast(blend(fg, bg, n / 100), bg)
      if (!worst || ratio < worst.ratio) worst = { name, ratio }
    }
    const ok = worst.ratio >= 4.5
    console.log(`[text-ink/${n}] 最低 ${worst.ratio.toFixed(2)}:1 @ ${worst.name}  ${ok ? 'PASS' : 'FAIL'}（${hits.length} 处；need 4.5:1）`)
    if (!ok) {
      failures.push(
        `text-ink/${n}: 最低 ${worst.ratio.toFixed(2)}:1 @ ${worst.name} < 4.5:1（${hits.length} 处，如 ${hits.slice(0, 3).join(', ')}）`,
      )
    }
  }
  console.log(`text-ink opacity tiers: ${tiers.size} 档 / ${tierHits} 处`)
}

// ── 4. 英文树正文行宽：max-w-3xl 只允许出现在多列网格行 ──
const enFiles = sourceFiles.filter((f) => f.replaceAll('\\', '/').includes('/src/app/en/'))
for (const file of enFiles) {
  const rel = path.relative(ROOT, file).replaceAll('\\', '/')
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/)
  lines.forEach((line, i) => {
    if (line.includes('max-w-3xl') && !line.includes('grid')) {
      failures.push(`${rel}:${i + 1}: 英文正文容器仍用 768px（约 100 字符/行），应改 max-w-[45ch]`)
    }
  })
}

const PROSE_FILES = [
  'src/app/en/terms/page.tsx',
  'src/app/en/privacy/page.tsx',
  'src/app/en/pricing/page.tsx',
  'src/app/en/mingshu/page.tsx',
]
for (const rel of PROSE_FILES) {
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8')
  if (!text.includes('max-w-[45ch]')) failures.push(`${rel}: 未收窄到 45–75 字符/行（缺 max-w-[45ch]）`)
}

console.log('')
for (const n of notes) console.log(`[baseline] ${n}`)
console.log(`\ncontrast pairs checked: ${checked}/${PAIRS.length}`)
if (failures.length) {
  console.error(`\nFAIL (${failures.length})`)
  for (const f of failures) console.error(`  - ${f}`)
  process.exit(1)
}
console.log('PASS  contrast & readability gate')
