// 硬编码底色 × 文字色 的对比度护栏（2026-12-19，2026-12-24 重写）
//
// 背景：check-contrast.mjs 只校验「令牌对」（--color-ink / --hw-surface …），
// 页头那种 `bg-white` + `text-ink` 的组合不在校验面上，于是暗色下白底白字活了很久。
// 第一版把色值写死在脚本里，结果「令牌自身在暗色下翻浅」这类组合它看不见
// （/tw/pricing 的 `bg-ink text-white`：亮色 13:1，暗色 1.17:1 —— 同一个类名，两套结果）。
//
// 这一版改成：从 src/app/globals.css 解析 :root 与暗色覆盖的**真实令牌值**，
// 把源码里出现的 class 组合按「亮色 / 暗色」各算一次对比度，任一方案不达 4.5:1 即翻红。
// 于是「浅底 + 浅字」这种配法（不管底色是写死的还是令牌翻出来的）都能被拦住。
//
// 另外保留第一版的非法透明度档检查（/300 之类 Tailwind 不生成的档位，等于没有底色）。
//
// 用法：node scripts/check-hardcoded-contrast.mjs
// 退出码：有命中 → 1

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const SRC = join(ROOT, 'src')
const CSS = join(SRC, 'app', 'globals.css')
const MIN = 4.5

// ── 1. 解析 globals.css 的令牌（亮色基线 + 暗色覆盖）──
function parseRootBlocks(css) {
  const darkAt = css.indexOf('@media (prefers-color-scheme: dark)')
  const blocks = []
  const re = /:root\s*\{([^}]*)\}/g
  let m
  while ((m = re.exec(css))) {
    blocks.push({ dark: darkAt >= 0 && m.index > darkAt, body: m[1] })
  }
  const read = (body) => {
    const map = {}
    for (const line of body.split(/\n/)) {
      const km = line.match(/^\s*(--[A-Za-z0-9-]+)\s*:\s*([^;]+);/)
      if (km) map[km[1]] = km[2].trim()
    }
    return map
  }
  const light = {}
  const dark = {}
  for (const b of blocks) Object.assign(b.dark ? dark : light, read(b.body))
  return { light, dark: { ...light, ...dark } }
}

const SCHEMES = parseRootBlocks(readFileSync(CSS, 'utf8'))

function hex(v, scheme, depth = 0) {
  if (!v || depth > 12) return null
  const s = String(v).trim()
  const ref = s.match(/^var\(\s*(--[A-Za-z0-9-]+)\s*(?:,[^)]*)?\)$/)
  if (ref) return hex(SCHEMES[scheme][ref[1]], scheme, depth + 1)
  let m = s.match(/^#([0-9a-fA-F]{3,8})$/)
  if (m) {
    let h = m[1]
    if (h.length === 3) h = h.split('').map((c) => c + c).join('')
    return '#' + h.slice(0, 6).toLowerCase()
  }
  m = s.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/)
  if (m) return '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('')
  return null
}

// ── 2. class → 令牌（只登记"明确知道指向哪个令牌"的类；新配色要加进这里才纳入校验）──
const CLASS = {
  // 底色
  'bg-white': { light: '#ffffff', dark: '#ffffff' },
  'bg-paper': '--color-paper',
  'bg-paper-dark': '--color-paper-dark',
  'bg-ink': '--color-ink',
  'bg-hw-surface': '--hw-surface',
  'bg-hw-tile': '--hw-tile',
  'bg-hw-bg': '--hw-bg',
  'bg-hw-solid': '--hw-solid-bg',
  'bg-hw-water': '--hw-water',
  'bg-hw-warn-bg': '--warn-bg',
  'bg-cinnabar': '#b94134',
  // 文字
  'text-white': '#ffffff',
  'text-ink': '--color-ink',
  'text-ink-light': '--color-ink-light',
  'text-hw-ink': '--hw-ink',
  'text-hw-mute': '--hw-mute',
  'text-hw-solid-fg': '--hw-solid-fg',
  'text-hw-water-ink': '--hw-waterInk',
  'text-hw-amber-ink': '--hw-amberInk',
  'text-hw-cinnabar-ink': '--hw-cinnabarInk',
  'text-hw-water': '--hw-water',
  'text-hw-wood-ink': '--hw-woodInk',
  'text-hw-earth-ink': '--hw-earthInk',
  'text-hw-fire-ink': '--hw-fireInk',
  'text-hw-metal-ink': '--hw-metalInk',
  'text-warn-ink': '--warn-ink',
  'text-danger-ink': '--danger-ink',
  'text-info-ink': '--info-ink',
  'text-ok-ink': '--ok-ink',
  'text-gold': '--color-gold',
  'text-cinnabar': '--color-cinnabar',
}

const BG = Object.keys(CLASS).filter((c) => c.startsWith('bg-'))
const FG = Object.keys(CLASS).filter((c) => c.startsWith('text-'))

const valueOf = (cls, scheme) => {
  const v = CLASS[cls]
  if (typeof v === 'string') return v.startsWith('#') ? v : hex(`var(${v})`, scheme)
  return v[scheme]
}

const parseHex = (h) => h.replace('#', '').match(/../g).map((x) => parseInt(x, 16))
const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4) }
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
const ratio = (a, b) => { const [x, y] = [lum(parseHex(a)), lum(parseHex(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) acc.push(...walk(p))
    else if (name.endsWith('.tsx')) acc.push(p)
  }
  return acc
}

const has = (seg, cls) => new RegExp(`(^|[\\s"'\`{])${cls}(?![\\w-])`).test(seg)

const fails = []
// 非法透明度档：/300 之类不存在于 Tailwind 的档位（合法只有 0~100 的十位/五档）
const ILLEGAL = /\b(?:bg|text|border|from|to|via)-[a-z-]+\/([1-9]\d{2}|[2-9]\d)\b/g

for (const file of walk(SRC)) {
  const rel = relative(ROOT, file).split(sep).join('/')
  readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, i) => {
    const at = `${rel}:${i + 1}`
    // 跳过注释行（注释里常引用旧类名做说明，不应算违规）
    if (/^\s*(\{\/\*|\*|\/\/|\/\*)/.test(line)) return
    for (const m of line.matchAll(ILLEGAL)) {
      // 排除 Tailwind 合法的 opacity 档：/5 /10 … /95 以及任意值 /[0.35]
      const n = Number(m[1])
      const legal = (n >= 5 && n <= 100 && n % 5 === 0) || /\[/.test(m[0])
      if (!legal) fails.push(`${at}  非法透明度档 "${m[0]}" —— 该类不生成任何样式，底色/文字色会丢失`)
    }
    // 按引号切段：每个 className 字面量单独成段，避免同行两个元素交叉配对产生误报
    for (const seg of line.split(/["'`]/)) {
      const bgs = BG.filter((c) => has(seg, c))
      const fgs = FG.filter((c) => has(seg, c))
      for (const b of bgs) for (const f of fgs) {
        for (const scheme of ['light', 'dark']) {
          const bg = valueOf(b, scheme)
          const fg = valueOf(f, scheme)
          if (!bg || !fg) continue
          const r = ratio(fg, bg)
          if (r < MIN) {
            fails.push(
              `${at}  [${scheme}] ${f}(${fg}) on ${b}(${bg}) = ${r.toFixed(2)}:1 < ${MIN}:1 —— 浅底浅字 / 深底深字`,
            )
          }
        }
      }
    }
  })
}

if (fails.length) {
  console.error(`HARDCODED_CONTRAST_FAIL  ${fails.length} 处`)
  for (const f of fails.slice(0, 40)) console.error('  ' + f)
  process.exit(1)
}
console.log('HARDCODED_CONTRAST_PASS')
