// 语言切换目标路径（纯函数，三棵树共用；供组件与断言直接调用）
//
// ★ 为什么不能只用 twinPath：twinPath 只认 /tw 前缀。英文页（/en/xxx）切中文时，
//   twinPath('/en/xxx','zh-Hant') 会原样返回 /en/xxx，再拼成 /tw/en/xxx 这种坏链接。
//   英文页必须先用 pathForLang 剥掉 /en 前缀。

import type { SiteLang } from './lang'
import { pathForLang } from './lang'
import { twinPath } from './hant'
import { EN_ROUTE_PATTERNS } from './en-routes.generated'
import { TW_ROUTE_PATTERNS, HANS_ROUTE_PATTERNS } from './locale-routes.generated'

// ★ 2026-12-19：语言切换器不再无条件给三种语言的目标。
//   英文树只镜像了一部分页面（src/app/en 的真实路由，见 en-routes.generated.ts），
//   简体可抓 URL 里有 70 条点 EN 会落到 404（如 /bazi/1990、/partners、/liunian/2028）。
//   判定源是「英文树的路由结构」本身，不是手写的页面类型白名单 —— 增删英文页后
//   重跑 npm run gen:en-routes（npm run build 已内置）即自动跟随。
const EN_MATCHERS = EN_ROUTE_PATTERNS.map((p) => new RegExp(p))
const TW_MATCHERS = TW_ROUTE_PATTERNS.map((p) => new RegExp(p))
const HANS_MATCHERS = HANS_ROUTE_PATTERNS.map((p) => new RegExp(p))

const matchesAny = (matchers: RegExp[], path: string) => matchers.some((re) => re.test(path))

function normalize(pathname: string): string {
  const stripped = pathname.replace(/^\/(tw|en)(?=\/|$)/, '') || '/'
  return stripped.length > 1 ? stripped.replace(/\/+$/, '') : '/'
}

/**
 * 该路径在英文树里是否有对应页面。
 * 传 / 或 /tw/xxx 都可以：先剥掉语言前缀再匹配。
 * 注意这是「路由存在」判定，不校验动态段取值（如 /en/article/<未翻译的 slug> 仍会 404）。
 */
export function hasEnglishPage(pathname: string): boolean {
  if (!pathname) return false
  return matchesAny(EN_MATCHERS, normalize(pathname))
}

/**
 * 该路径在繁体树里是否有对应页面（用来决定「繁體」入口渲不渲染）。
 * ★ 关键：/bazi/{年}[/{月}[/{日}]] 在繁体树里根本不存在，proxy 对 /tw/bazi/** 一律 410，
 *   所以这些页不能再给出「繁體」入口。判定源是 src/app/tw 的真实路由（locale-routes.generated.ts）。
 */
export function hasHantPage(pathname: string): boolean {
  if (!pathname) return false
  // 与渲染出的 href 用同一个函数推导，避免「判定」和「链接」两套口径
  const target = langSwitchHref(pathname, 'zh-Hant').replace(/^\/tw(?=\/|$)/, '') || '/'
  return matchesAny(TW_MATCHERS, target.length > 1 ? target.replace(/\/+$/, '') : '/')
}

/**
 * 该路径在简体树里是否有对应页面（用来决定「简体」入口渲不渲染）。
 * 例：/tw/age、/tw/shengxiao/{属相}/age 没有简体版，就不该给「简体」链接。
 */
export function hasHansPage(pathname: string): boolean {
  if (!pathname) return false
  const target = langSwitchHref(pathname, 'zh-Hans')
  return matchesAny(HANS_MATCHERS, target.length > 1 ? target.replace(/\/+$/, '') : '/')
}

/**
 * 简体→繁体的切换目标；没有繁体对应页时返回 null（调用方就不渲染该入口）。
 * ★ 2026-12-19 例外：/bazi/* 在繁体树整体不存在（proxy 对 /tw/bazi/** 一律 410，
 *   入口 /tw/bazi 只 301 回 /tw）。这类页不能把繁体入口藏掉 —— 繁体用户落进来就无路可走，
 *   所以「繁體」回落 /tw。只是换一个链接目标：不新增路由、不新增可抓 URL、不改 noindex/robots。
 */
export function hantSwitchHref(pathname: string): string | null {
  if (!pathname) return null
  if (hasHantPage(pathname)) return langSwitchHref(pathname, 'zh-Hant')
  return /^\/bazi(\/|$)/.test(normalize(pathname)) ? '/tw' : null
}

export function langSwitchHref(pathname: string, target: SiteLang): string {
  if (pathname.startsWith('/en')) return pathForLang(pathname, target)
  if (target === 'en') return pathForLang(pathname, 'en')
  if (target === 'zh-Hant') return twinPath(pathname, 'zh-Hant')
  return twinPath(pathname, 'zh-Hans')
}
