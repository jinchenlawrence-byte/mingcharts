// 英文路由清单生成器（2026-12-19）
//
// 用途：语言切换器要判断「当前路径有没有英文版」。这份判断必须来自
// src/app/en 的真实路由结构，不能手写页面类型白名单 —— 否则新增英文页时
// 会忘记加、删掉英文页时会留下 404 的 EN 入口。
//
// 用法：
//   npm run gen:en-routes   # 重新生成 src/lib/en-routes.generated.ts
//   npm run build           # 已内置，构建前自动跑一次
//
// 动态段：[slug] → [^/]+，[...slug] → .+
// 路由组 (group) 与私有目录 _xxx 不参与路径。

import { readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
const EN_DIR = join(root, 'src', 'app', 'en')
const OUT = join(root, 'src', 'lib', 'en-routes.generated.ts')

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, acc)
    else if (name === 'page.tsx' || name === 'route.ts') acc.push(p)
  }
  return acc
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 返回英文树的全部路由正则（不带引号，形如 ^/article/[^/]+$） */
export function buildPatterns() {
  const seen = new Set()
  for (const file of walk(EN_DIR)) {
    const segs = relative(EN_DIR, file)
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

export function renderFile(patterns) {
  return [
    '// 自动生成，勿手改：node scripts/gen-en-routes.mjs',
    '// 来源：src/app/en/**/page.tsx 的真实路由结构（语言切换器据此判断要不要出 EN 入口）',
    '// 新增/删除英文页后跑 npm run gen:en-routes（npm run build 也会自动跑）。',
    '',
    'export const EN_ROUTE_PATTERNS: readonly string[] = [',
    ...patterns.map((p) => `  '${p}',`),
    ']',
    '',
  ].join('\n')
}

const invokedDirectly = process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('scripts/gen-en-routes.mjs')
if (invokedDirectly) {
  const patterns = buildPatterns()
  writeFileSync(OUT, renderFile(patterns), 'utf8')
  console.log(`EN_ROUTE_PATTERNS: ${patterns.length} 条 → src/lib/en-routes.generated.ts`)
}
