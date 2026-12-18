// 语言切换目标路径（纯函数，三棵树共用；供组件与断言直接调用）
//
// ★ 为什么不能只用 twinPath：twinPath 只认 /tw 前缀。英文页（/en/xxx）切中文时，
//   twinPath('/en/xxx','zh-Hant') 会原样返回 /en/xxx，再拼成 /tw/en/xxx 这种坏链接。
//   英文页必须先用 pathForLang 剥掉 /en 前缀。

import type { SiteLang } from './lang'
import { pathForLang } from './lang'
import { twinPath } from './hant'
import { EN_ROUTE_PATTERNS } from './en-routes.generated'

// ★ 2026-12-19：语言切换器不再无条件给三种语言的目标。
//   英文树只镜像了一部分页面（src/app/en 的真实路由，见 en-routes.generated.ts），
//   简体可抓 URL 里有 70 条点 EN 会落到 404（如 /bazi/1990、/partners、/liunian/2028）。
//   判定源是「英文树的路由结构」本身，不是手写的页面类型白名单 —— 增删英文页后
//   重跑 npm run gen:en-routes（npm run build 已内置）即自动跟随。
const EN_MATCHERS = EN_ROUTE_PATTERNS.map((p) => new RegExp(p))

/**
 * 该路径在英文树里是否有对应页面。
 * 传 / 或 /tw/xxx 都可以：先剥掉语言前缀再匹配。
 * 注意这是「路由存在」判定，不校验动态段取值（如 /en/article/<未翻译的 slug> 仍会 404）。
 */
export function hasEnglishPage(pathname: string): boolean {
  if (!pathname) return false
  const stripped = pathname.replace(/^\/(tw|en)(?=\/|$)/, '') || '/'
  const normalized = stripped.length > 1 ? stripped.replace(/\/+$/, '') : '/'
  return EN_MATCHERS.some((re) => re.test(normalized))
}

export function langSwitchHref(pathname: string, target: SiteLang): string {
  if (pathname.startsWith('/en')) return pathForLang(pathname, target)
  if (target === 'en') return pathForLang(pathname, 'en')
  if (target === 'zh-Hant') return twinPath(pathname, 'zh-Hant')
  return twinPath(pathname, 'zh-Hans')
}
