// 繁中 / 简中路由清单生成器（2026-12-19）
//
// 用途：语言切换器的「繁體」「简体」入口只在目标语言真有对应页面时才渲染。
// 典型坑：/bazi/1990 这类简中年份页没有繁体对应页（/tw/bazi/** 被 proxy 一律 410），
// 过去切换器无条件给出 /tw/bazi/1990，点过去是 410。
//
// 判定源是目录结构本身，不是页面类型白名单：
//   . 繁体：src/app/tw/**\/page.tsx
//   . 简体：src/app/(zh)/**\/page.tsx（路由组不入路径）
//
// 用法：
//   npm run gen:tw-routes   # 重新生成 src/lib/locale-routes.generated.ts
//   npm run build           # 已内置，构建前自动跑一次
//
// 动态段：[slug] → [^/]+，[...slug] → .+
// 路由组 (group) 与私有目录 _xxx 不参与路径。
// ★ 与 gen-en-routes.mjs 保持同一套规则；改这里时同步改那边。

import { readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const TW_DIR = join(root, 'src', 'app', 'tw')
const ZH_DIR = join(root, 'src', 'app', '(zh)')
const OUT = join(root, 'src', 'lib', 'locale-routes.generated.ts')

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, acc)
    else if (name === 'page.tsx' || name === 'route.ts') acc.push(p)
  }
  return acc
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 把某个路由根目录下的文件树转成正则清单（形如 ^/article/[^/]+$） */
function patternsFor(dir) {
  const seen = new Set()
  for (const file of walk(dir)) {
    const segs = relative(dir, file)
      .split(sep)
      .slice(0, -1)
      .filter((s) => !/^\(.*\)$/.test(s) && !s.startsWith('_'))
    if (segs.length === 0) {
      seen.add('^/$')
      continue
    }
    const body = segs
      .map((s) => {
        if (/^\[\.\.\..+\]$/.test(s)) return '.+'
        if (/^\[.+\]$/.test(s)) return '[^/]+'
        return escape(s)
      })
      .join('/')
    seen.add(`^/${body}$`)
  }
  return [...seen].sort()
}

/** 繁体树（src/app/tw）去掉 /tw 前缀后的路径清单 */
export function buildTwPatterns() {
  return patternsFor(TW_DIR)
}

/** 简体树（src/app/(zh)）的路径清单 */
export function buildHansPatterns() {
  return patternsFor(ZH_DIR)
}

export function renderFile(tw, hans) {
  return [
    '// 自动生成，勿手改：node scripts/gen-tw-routes.mjs',
    '// 来源：src/app/tw 与 src/app/(zh) 的真实路由结构（语言切换器据此决定繁/简入口要不要渲染）',
    '// 新增/删除页面后跑 npm run gen:tw-routes（npm run build 也会自动跑）。',
    '',
    '/** 繁体树路径（不含 /tw 前缀） */',
    'export const TW_ROUTE_PATTERNS: readonly string[] = [',
    ...tw.map((p) => `  '${p}',`),
    ']',
    '',
    '/** 简体树路径（路由组 (zh) 已剥离） */',
    'export const HANS_ROUTE_PATTERNS: readonly string[] = [',
    ...hans.map((p) => `  '${p}',`),
    ']',
    '',
  ].join('\n')
}

const invokedDirectly = process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('scripts/gen-tw-routes.mjs')
if (invokedDirectly) {
  const tw = buildTwPatterns()
  const hans = buildHansPatterns()
  writeFileSync(OUT, renderFile(tw, hans), 'utf8')
  console.log(`TW_ROUTE_PATTERNS: ${tw.length} 条 / HANS_ROUTE_PATTERNS: ${hans.length} 条 → src/lib/locale-routes.generated.ts`)
}
