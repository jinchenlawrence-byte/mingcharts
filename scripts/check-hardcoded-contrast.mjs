// 硬编码底色 × 文字色 的对比度护栏（2026-12-19）
//
// 背景：check-contrast.mjs 只校验「令牌对」（--color-ink / --hw-surface …），
// 页头那种 `bg-white` + `text-ink` 的组合不在校验面上，于是暗色下白底白字活了很久。
// 这个脚本补上另一半：扫 src 里写死的一对底色/文字色，按 WCAG 算比值；
// 同时抓 `bg-paper-dark/300` 这类非法透明度档（类根本不生效，等于没底色）。
//
// 阈值：小字 4.5:1（本轮所有命中都是 ≤13px 的正文/徽标）。
// 用法：node scripts/check-hardcoded-contrast.mjs

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const SRC = join(ROOT, 'src')
const MIN = 4.5

// 只登记「明确知道色值」的类，避免误报；新配色要放进这里才纳入校验。
const BG = {
  'bg-white': '#ffffff',
  'bg-paper': '#f7f3eb',
  'bg-paper-dark': '#efe9dc',
  'bg-ink': '#2c2c43',
  'bg-hw-water': '#3a66ff',
  'bg-hw-surface': '#ffffff',
  'bg-hw-tile': '#f7f7fd',
  'bg-cinnabar': '#b94134',
  'bg-gold': '#9a8c4a',
  'bg-indigo-500': '#6366f1',
  'bg-green-600': '#16a34a',
  'bg-amber-600': '#d97706',
}
const FG = {
  'text-white': '#ffffff',
  'text-ink': '#2c2c43',
  'text-ink-light': '#5a5a73',
  'text-hw-mute': '#625f8a',
  'text-gold': '#9a8c4a',
  'text-cinnabar': '#b94134',
}

const hex = (h) => h.replace('#', '').match(/../g).map((x) => parseInt(x, 16))
const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4) }
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
const ratio = (a, b) => { const [x, y] = [lum(hex(a)), lum(hex(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) acc.push(...walk(p))
    else if (name.endsWith('.tsx')) acc.push(p)
  }
  return acc
}

const fails = []
// 非法透明度档：/300 之类不存在于 Tailwind 的档位（合法只有 0~100 的十位/五档）
const ILLEGAL = /\b(?:bg|text|border|from|to|via)-[a-z-]+\/([1-9]\d{2}|[2-9]\d)\b/g

for (const file of walk(SRC)) {
  const rel = relative(ROOT, file).split(sep).join('/')
  readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, i) => {
    const at = `${rel}:${i + 1}`
    // 跳过注释行（注释里常引用旧类名做说明，不应算违规）
    if (/^\s*(\{\/\*|\*|\/\/)/.test(line)) return
    for (const m of line.matchAll(ILLEGAL)) {
      // 排除 Tailwind 合法的 opacity 档：/5 /10 … /95 以及任意值 /[0.35]
      const n = Number(m[1])
      const legal = (n >= 5 && n <= 100 && n % 5 === 0) || /\[/.test(m[0])
      if (!legal) fails.push(`${at}  非法透明度档 "${m[0]}" —— 该类不生成任何样式，底色/文字色会丢失`)
    }
    const bgs = Object.keys(BG).filter((c) => new RegExp(`(^|\\s)${c}(\\s|"|'|$)`).test(line))
    const fgs = Object.keys(FG).filter((c) => new RegExp(`(^|\\s)${c}(\\s|"|'|$)`).test(line))
    for (const b of bgs) for (const f of fgs) {
      const r = ratio(FG[f], BG[b])
      if (r < MIN) fails.push(`${at}  ${f} on ${b} = ${r.toFixed(2)}:1 < ${MIN}:1（小字不达 WCAG AA）`)
    }
  })
}

if (fails.length) {
  console.error(`HARDCODED_CONTRAST_FAIL  ${fails.length} 处`)
  for (const f of fails.slice(0, 40)) console.error('  ' + f)
  process.exit(1)
}
console.log('HARDCODED_CONTRAST_PASS')
