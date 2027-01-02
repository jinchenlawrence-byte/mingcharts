'use client'

// 三棵树共用的页头（2026-11-04 统一第一批）
//
// 此前：简体 Nav.tsx 一个客户端胶囊；繁体 layout 手写 13 个链接；英文 layout 手写 10 个链接。
// 现在：一个组件 + locale 参数。三棵树只传 locale，链接清单统一来自 lib/site-nav.ts。
//
// 保留简体现有能力（用户硬要求）：
//   · Supabase 登录态胶囊（已登录 → 账号下拉：会员中心 / 我的命盘 / 我的报告 / 账号设置 / 退出登录）
//   · 移动端工具行横向滚动，登录与语言切换固定在右侧，不随工具行滚走
//   · 入口不做断点隐藏（任一树少一个入口都会被 scripts/test-nav-parity.mjs 判红）

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { getSupabase } from '@/lib/supabase'
import { BRAND_DOTS } from '@/lib/visual-tokens'
import type { SiteLang } from '@/lib/lang'
import { pathForLang } from '@/lib/lang'
import { itemsFor, hrefFor, ACCOUNT_ITEMS, BRAND, NAV_ARIA, AUTH_LABEL, ACCOUNT_BUTTON, SIGN_OUT_LABEL, primaryNav, moreNav } from '@/lib/site-nav'
import SiteNav from '@/components/SiteNav'
import LangSwitcher from '@/components/LangSwitcher'

// 五行点 · 品牌标识（木火土金水）：色值与 --hw-* 令牌同源
const DOTS = BRAND_DOTS
const menuLabels = {
  'zh-Hans': { open: '菜单', close: '关闭菜单' },
  'zh-Hant': { open: '選單', close: '關閉選單' },
  en: { open: 'Menu', close: 'Close menu' },
}

export default function SiteHeader({ locale = 'zh-Hans' }: { locale?: SiteLang }) {
  const router = useRouter()
  const [email, setEmail] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  // ★ 2026-12-19 M1：<sm 用抽屉替代整条导航（390 下整条放不下，登录被挤出屏）
  const [drawer, setDrawer] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const drawerRef = useRef<HTMLDivElement>(null)
  const drawerBtnRef = useRef<HTMLButtonElement>(null)
  const drawerFirstRef = useRef<HTMLAnchorElement>(null)

  useEffect(() => {
    const supabase = getSupabase()
    supabase.auth.getSession().then(({ data: { session } }) => {
      setEmail(session?.user?.email ?? null)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setEmail(session?.user?.email ?? null)
      }
    )
    return () => subscription.unsubscribe()
  }, [])

  // 点菜单外部 / 按 Esc 自动收起
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  // 抽屉：Esc / 点外部关闭，打开时把焦点移到第一项，关闭时还给按钮
  useEffect(() => {
    if (!drawer) return
    drawerFirstRef.current?.focus()
    const onDown = (e: MouseEvent) => {
      if (drawerRef.current && !drawerRef.current.contains(e.target as Node)) setDrawer(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawer(false)
        drawerBtnRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [drawer])

  const handleLogout = async () => {
    setOpen(false)
    await getSupabase().auth.signOut()
    router.push(pathForLang('/', locale))
  }

  const accountItems = itemsFor(locale, ACCOUNT_ITEMS)
  const navItems = [...primaryNav(locale), ...moreNav(locale)]

  return (
    <nav
      aria-label={NAV_ARIA[locale]}
      className="hw-site-header sticky top-3 z-50 mx-auto mt-4 flex w-[calc(100%-2rem)] max-w-[1240px] items-center justify-between gap-2 rounded-full border border-ink/10 bg-[var(--hw-surface)] py-2 pl-3 pr-2 shadow-[var(--sh-2)] backdrop-blur-md sm:gap-3 sm:pl-5"
    >
      <Link
        href={pathForLang('/', locale)}
        className="flex shrink-0 items-center gap-2.5 font-serif-sc text-lg font-black leading-none text-ink sm:mr-4 sm:text-xl"
      >
        <span>{BRAND[locale]}</span>
        <span className="hidden gap-[3px] sm:flex" aria-hidden="true">
          {DOTS.map((c) => (
            <i key={c} className="h-[7px] w-[7px] rounded-full" style={{ background: c }} />
          ))}
        </span>
      </Link>
      <div className="flex min-w-0 flex-1 items-center justify-start gap-2 sm:gap-3">
        {/* ★ M1：<sm 由抽屉承载整条导航，桌面端行为不变 */}
        <div className="hidden min-w-0 items-center sm:flex">
          <SiteNav locale={locale} />
        </div>
        {/* 语言切换固定在工具行之外，移动端横向滚动时仍始终可见（<sm 收进抽屉） */}
        <LangSwitcher locale={locale} className="hidden shrink-0 whitespace-nowrap text-ink/70 transition-colors hover:text-ink sm:inline" />
        {email ? (
          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={open}
              className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-ink/10 bg-[var(--hw-surface)] px-3 py-1.5 text-[13px] font-medium text-ink/70 transition-colors hover:border-ink/25 hover:text-ink sm:text-[15px]"
            >
              {ACCOUNT_BUTTON[locale]}
              <svg
                viewBox="0 0 12 8"
                aria-hidden="true"
                className={`h-[7px] w-[11px] transition-transform ${open ? 'rotate-180' : ''}`}
              >
                <path d="M1 1.5 6 6.5l5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <div
              role="menu"
              className={
                open
                  ? 'absolute right-0 top-full z-50 mt-2 w-[212px] rounded-2xl border border-ink/10 bg-[var(--hw-surface)] py-1.5 shadow-[var(--sh-3)]'
                  : 'hidden'
              }
            >
              <p className="truncate border-b border-ink/10 px-3.5 pb-2.5 text-[12px] text-ink/70">
                {email}
              </p>
              {accountItems.map((item) => (
                <Link
                  key={item.path}
                  href={hrefFor(item, locale)}
                  onClick={() => setOpen(false)}
                  className="block px-3.5 py-2 text-[14px] text-ink/70 transition-colors hover:bg-ink/5 hover:text-ink"
                >
                  {item.label[locale]}
                </Link>
              ))}
              <div className="my-1 h-px bg-ink/10" />
              <button
                type="button"
                onClick={handleLogout}
                className="block w-full px-3.5 py-2 text-left text-[14px] text-ink/70 transition-colors hover:bg-ink/5 hover:text-ink"
              >
                {SIGN_OUT_LABEL[locale]}
              </button>
            </div>
          </div>
        ) : (
          <Link
            href={pathForLang('/auth', locale)}
            className="shrink-0 rounded-full px-3.5 py-2 text-[13px] font-bold transition hover:brightness-110 sm:px-5 sm:text-[15px]"
            style={{ background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-fg)' }}
          >
            {locale === 'en' ? (
              <>
                <span className="hidden min-[380px]:inline">{AUTH_LABEL[locale]}</span>
                <span className="min-[380px]:hidden">Sign in</span>
              </>
            ) : AUTH_LABEL[locale]}
          </Link>
        )}
      </div>
      <button
        ref={drawerBtnRef}
        type="button"
        onClick={() => setDrawer(true)}
        aria-expanded={drawer}
        aria-controls="mobile-nav-drawer"
        aria-label={`${NAV_ARIA[locale]} · ${menuLabels[locale].open}`}
        className="shrink-0 rounded-full border border-ink/10 px-3 py-2 text-[13px] font-medium text-ink/70 transition-colors hover:text-ink sm:hidden"
      >
        {menuLabels[locale].open}
      </button>

      {drawer && (
        <div className="fixed inset-0 z-[60] bg-black/40 sm:hidden">
          <div
            id="mobile-nav-drawer"
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label={NAV_ARIA[locale]}
            className="absolute right-3 top-3 max-h-[calc(100vh-24px)] w-[min(320px,calc(100vw-24px))] overflow-y-auto rounded-2xl border border-ink/10 bg-[var(--hw-surface)] p-3 shadow-[var(--sh-3)]"
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="font-serif-sc text-[15px] font-black text-ink">{BRAND[locale]}</span>
              <button
                type="button"
                onClick={() => { setDrawer(false); drawerBtnRef.current?.focus() }}
                aria-label={menuLabels[locale].close}
                className="min-h-11 min-w-11 rounded-full px-2 py-1 text-[13px] text-ink/70 transition-colors hover:text-ink"
              >
                ✕
              </button>
            </div>
            <nav aria-label={NAV_ARIA[locale]} className="flex flex-col">
              {navItems.map((item, i) => (
                <Link
                  key={item.path}
                  ref={i === 0 ? drawerFirstRef : undefined}
                  href={hrefFor(item, locale)}
                  onClick={() => setDrawer(false)}
                  className="rounded-lg px-2 py-2 text-[14px] text-ink/70 transition-colors hover:bg-ink/5 hover:text-ink"
                >
                  {item.label[locale]}
                </Link>
              ))}
            </nav>
            <div className="my-2 h-px bg-ink/10" />
            <div className="px-2 py-1">
              <LangSwitcher locale={locale} />
            </div>
            <div className="my-2 h-px bg-ink/10" />
            {email ? (
              <div>
                <p className="truncate px-2 pb-1 text-[12px] text-ink/70">{email}</p>
                {accountItems.map((item) => (
                  <Link
                    key={item.path}
                    href={hrefFor(item, locale)}
                    onClick={() => setDrawer(false)}
                    className="block rounded-lg px-2 py-2 text-[14px] text-ink/70 transition-colors hover:bg-ink/5 hover:text-ink"
                  >
                    {item.label[locale]}
                  </Link>
                ))}
                <button
                  type="button"
                  onClick={async () => { setDrawer(false); await handleLogout() }}
                  className="block w-full rounded-lg px-2 py-2 text-left text-[14px] text-ink/70 transition-colors hover:bg-ink/5 hover:text-ink"
                >
                  {SIGN_OUT_LABEL[locale]}
                </button>
              </div>
            ) : (
              <Link
                href={pathForLang('/auth', locale)}
                onClick={() => setDrawer(false)}
                className="block rounded-full px-3.5 py-2.5 text-center text-[14px] font-bold"
                style={{ background: 'var(--btn-primary-bg)', color: 'var(--btn-primary-fg)' }}
              >
                {AUTH_LABEL[locale]}
              </Link>
            )}
          </div>
        </div>
      )}
    </nav>
  )
}
