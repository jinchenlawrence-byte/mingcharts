'use client'

// 文章阅读深度（2026-11-30）：25/50/75/100% 各报一次。
// 之前内容页只有 page_view，无法区分「读完了」「没读就走」。
// 用正文容器的可见比例做代理指标，passive + rAF 节流，不阻塞滚动。
import { useEffect } from 'react'
import { track } from '@/lib/track'

const MARKS = [25, 50, 75, 100]

export default function ArticleScrollDepth({ targetId, slug }: { targetId: string; slug: string }) {
  useEffect(() => {
    const el = document.getElementById(targetId)
    if (!el) return
    const fired = new Set<number>()
    let raf = 0

    const measure = () => {
      raf = 0
      const rect = el.getBoundingClientRect()
      const total = Math.max(1, rect.height)
      // 正文已经进入视口的高度占比；文章短于一屏时直接算 100%
      const seen = Math.min(total, Math.max(0, window.innerHeight - rect.top))
      const pct = Math.round((seen / total) * 100)
      for (const mark of MARKS) {
        if (pct >= mark && !fired.has(mark)) {
          fired.add(mark)
          track('article_scroll', { pct: mark, slug })
        }
      }
    }

    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure)
    }

    measure()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [targetId, slug])

  return null
}
