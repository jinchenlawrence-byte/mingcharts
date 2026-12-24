// 全页对比度实测扫描（CDP，2026-12-24）
//
// 背景：check-contrast.mjs 只看「令牌对」，check-hardcoded-contrast.mjs 只看源码里写死的类名对；
// 两者都抓不到「令牌在暗色下翻成浅色 + 字面写 text-white」这类跨文件的组合失效
// （/tw/liunian 目標流年选中项、/tw/pricing 的 bg-ink + text-white 按钮都是这一类）。
//
// 这个脚本走真实渲染：headless Chrome + CDP 打开页面，遍历所有可见文本节点，
// 取 getComputedStyle 的前景色，并逐层向上回溯祖先的 background-color / background-image，
// 做半透明叠加与 opacity 连乘，得到「实际落到像素上的背景色」，再按 WCAG 2.x 算比值。
//
// 门槛（AA）：正文 4.5:1；≥24px 或 ≥18.66px 且粗细 ≥700 的大字 3:1。
//
// 用法：
//   node scripts/scan-contrast-cdp.mjs --scheme=dark
//   node scripts/scan-contrast-cdp.mjs --scheme=light --routes=/tw/pricing,/tw/liunian
//   node scripts/scan-contrast-cdp.mjs --scheme=dark --json=temp/contrast-after-dark.json
// 参数：--scheme dark|light（默认 dark） --base 站点根（默认 http://localhost:3000）
//      --routes 逗号分隔的路径（默认下表四条） --json 结果落盘路径 --min 覆盖阈值（默认 AA）
// 退出码：发现低于门槛的文本节点 → 1（便于以后接进流水线）

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const ROOT = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..')

const args = new Map(
  process.argv.slice(2).map((a) => {
    const m = a.match(/^--([^=]+)=(.*)$/)
    return m ? [m[1], m[2]] : [a.replace(/^--/, ''), 'true']
  }),
)
const SCHEME = args.get('scheme') === 'light' ? 'light' : 'dark'
const BASE = args.get('base') || 'http://localhost:3000'
const ROUTES = (args.get('routes') ||
  '/tw/pricing,/tw/liunian,/tw/mingshu,/tw/mingshu/demo').split(',').map((r) => r.trim()).filter(Boolean)
const JSON_OUT = args.get('json') ? resolve(ROOT, args.get('json')) : null
// --dump：不做门槛过滤，把每个可见文本节点都写进 JSON（用于取"修复后实测比值"与人工复核）
const DUMP_ALL = args.get('dump') === 'true'
// --session=temp/seed.json：登录态扫描（把 Supabase 会话注入同源 localStorage，用于付费报告页）
const SESSION_PATH = args.get('session') ? resolve(ROOT, args.get('session')) : null
// --proxy=http://127.0.0.1:7897：浏览器侧代理（本机直连 supabase.co 会被干扰）
const PROXY = args.get('proxy') || process.env.CHROME_PROXY || null
// --wait=ms：导航后等待时长（付费报告要等客户端拉 Supabase + 渲染）
const WAIT = Number(args.get('wait') || 1500)

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].filter(Boolean)

// ── 页内扫描器：枚举可见文本节点 → 前景色 × 实际背景色 → WCAG ──
const SCANNER = String.raw`
(() => {
  const DUMP_ALL = ${DUMP_ALL};
  // 颜色一律丢进 1×1 canvas 取真实像素：Tailwind v4 默认调色板算出来是 oklch()，
  // 只认 rgba() 的正则会把它当成"没有底色"，于是白字被误判成白底白字。
  const cv = document.createElement('canvas');
  cv.width = 1; cv.height = 1;
  const ctx2d = cv.getContext('2d', { willReadFrequently: true });
  const parse = (s) => {
    if (!s) return null;
    const str = String(s).trim();
    if (!str || str === 'none' || str === 'transparent') return null;
    ctx2d.clearRect(0, 0, 1, 1);
    ctx2d.fillStyle = 'rgba(0, 0, 0, 0)';
    ctx2d.fillStyle = str;
    if (ctx2d.fillStyle === 'rgba(0, 0, 0, 0)') return null;
    ctx2d.fillRect(0, 0, 1, 1);
    const d = ctx2d.getImageData(0, 0, 1, 1).data;
    if (!d[3]) return null;
    return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
  };
  const COLOR_TOKEN =
    /(?:rgba?|oklch|oklab|hsl|hsla|lab|lch|color)\([^)]*\)|#[0-9a-fA-F]{3,8}/g;
  const over = (f, b) => ({
    r: f.r * f.a + b.r * (1 - f.a),
    g: f.g * f.a + b.g * (1 - f.a),
    b: f.b * f.a + b.b * (1 - f.a),
    a: 1,
  });
  const lin = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const contrast = (a, b) => {
    const x = lum(a), y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  const hex = (c) =>
    '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

  // 逐层回溯背景：background-color（含 alpha）+ 渐变（取首色标）+ 祖先 opacity 连乘
  const bgAt = (el) => {
    const layers = [];
    let gradient = false;
    let opacity = 1;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      opacity *= Number(cs.opacity === '' ? 1 : cs.opacity);
      const img = cs.backgroundImage;
      if (img && img !== 'none' && /gradient/i.test(img)) {
        const cols = img.match(COLOR_TOKEN);
        if (cols && cols.length) {
          // 渐变取所有色标的平均，避免只取到一端
          const parsed = cols.map(parse).filter(Boolean);
          if (parsed.length) {
            const avg = parsed.reduce((acc, c) => ({ r: acc.r + c.r / parsed.length, g: acc.g + c.g / parsed.length, b: acc.b + c.b / parsed.length, a: acc.a + c.a / parsed.length }), { r: 0, g: 0, b: 0, a: 0 });
            layers.push(avg);
            gradient = true;
          }
        }
      }
      const bg = parse(cs.backgroundColor);
      if (bg && bg.a > 0) layers.push(bg);
    }
    let acc = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) acc = over(layers[i], acc);
    return { color: acc, gradient, opacity };
  };

  const sel = (el) => {
    const parts = [];
    let n = el;
    for (let i = 0; i < 3 && n && n.nodeType === 1 && n !== document.body; i++) {
      let s = n.tagName.toLowerCase();
      if (n.id) s += '#' + n.id;
      else s += [...n.classList].slice(0, 2).map((c) => '.' + c).join('');
      parts.unshift(s);
      n = n.parentElement;
    }
    return parts.join(' > ') || 'body';
  };

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const known = new Map();
  let seen = 0;
  let pass = 0;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const text = (node.nodeValue || '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const el = node.parentElement;
    if (!el) continue;
    if (/^(script|style|noscript|title)$/i.test(el.tagName)) continue;
    if (el.closest('svg')) continue;
    if (el.closest('[aria-hidden="true"]')) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const fgRaw = parse(cs.color);
    if (!fgRaw) continue;
    const bg = bgAt(el);
    if (bg.opacity === 0) continue;
    const fg = { ...fgRaw, a: fgRaw.a * bg.opacity };
    const effFg = fg.a < 1 ? over(fg, bg.color) : fg;
    seen++;
    const fs = parseFloat(cs.fontSize) || 16;
    const fw = Number(cs.fontWeight) || 400;
    const large = fs >= 24 || (fs >= 18.66 && fw >= 700);
    const need = large ? 3 : 4.5;
    const ratio = contrast(effFg, bg.color);
    if (ratio >= need && !DUMP_ALL) { pass++; continue; }
    const key = sel(el) + '|' + hex(effFg) + '|' + hex(bg.color);
    if (known.has(key)) { known.get(key).hits++; continue; }
    known.set(key, {
      sel: sel(el),
      text: text.slice(0, 40),
      fg: hex(effFg) + (fg.a < 1 ? ' (a' + fg.a.toFixed(2) + ')' : ''),
      bg: hex(bg.color) + (bg.gradient ? ' (grad)' : ''),
      ratio: +ratio.toFixed(2),
      need,
      px: Math.round(fs),
      bold: fw >= 700,
      hits: 1,
    });
  }
  return { scheme: 'x', seen, pass, fails: [...known.values()].sort((a, b) => a.ratio - b.ratio) };
})()
`

// ── 原生控件弹层扫描器（select / datalist）──
// 背景：/tw 排盘页「出生地」是原生 <select>，弹层由浏览器渲染，DOM 里只有 <option>。
// 选项文字取的是 select 的计算 color，而弹层底由 color-scheme 决定；
// 暗色主题下若没声明 color-scheme: dark，弹层仍是白底 → 浅字压白底。
const NATIVE_SCANNER = String.raw`
(() => {
  const cv = document.createElement('canvas'); cv.width = 1; cv.height = 1;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  const parse = (s) => {
    if (!s) return null;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = 'rgba(0, 0, 0, 0)';
    ctx.fillStyle = String(s).trim();
    if (ctx.fillStyle === 'rgba(0, 0, 0, 0)') return null;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    if (!d[3]) return null;
    return { r: d[0], g: d[1], b: d[2], a: d[3] / 255 };
  };
  const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const sel = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    else s += [...el.classList].slice(0, 2).map((c) => '.' + c).join('');
    return s;
  };
  const DARK_CANVAS = { r: 27, g: 27, b: 27, a: 1 };
  const LIGHT_CANVAS = { r: 255, g: 255, b: 255, a: 1 };

  const out = [];
  const targets = [...document.querySelectorAll('select, input[list]')];
  for (const el of targets) {
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2 || cs.display === 'none' || cs.visibility === 'hidden') continue;
    const scheme = cs.colorScheme || 'normal';
    const darkScheme = /dark/.test(scheme) && !/^light$/.test(scheme);
    let opts = [];
    let listKind = 'select';
    if (el.tagName === 'SELECT') opts = [...el.options];
    else {
      const dl = document.getElementById(el.getAttribute('list'));
      if (dl) { opts = [...dl.querySelectorAll('option')]; listKind = 'datalist' }
    }
    if (!opts.length) continue;
    // 弹层底：option 自己声明了不透明底色就用它，否则按 color-scheme 判浏览器默认画布
    const optBg = parse(getComputedStyle(opts[0]).backgroundColor);
    const popupBg = optBg && optBg.a > 0.99 ? optBg : darkScheme ? DARK_CANVAS : LIGHT_CANVAS;
    // 选项文字：option 自己的 color（多数 UA 继承 select 的 color）
    const optFg = parse(getComputedStyle(opts[0]).color) || parse(cs.color);
    if (!optFg) continue;
    const fg = optFg.a < 1 ? { ...optFg, a: 1 } : optFg;
    const ratio = contrast(fg, popupBg);
    out.push({
      sel: sel(el),
      kind: listKind,
      options: opts.length,
      fg: hex(fg) + (optFg.a < 1 ? ' (a' + optFg.a.toFixed(2) + ')' : ''),
      bg: hex(popupBg) + (optBg && optBg.a > 0.99 ? ' (option 显式底色)' : ' (color-scheme=' + scheme + ')'),
      scheme,
      ratio: +ratio.toFixed(2),
      need: 4.5,
    });
  }
  return out;
})()
`

// ── 极简 CDP 客户端（WebSocket + 请求 id 表）──
class Cdp {
  constructor(ws) {
    this.ws = ws
    this.id = 0
    this.pending = new Map()
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : '')
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve: res, reject } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        msg.error ? reject(new Error(msg.error.message)) : res(msg.result)
      }
    })
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id
    const payload = { id, method, params }
    if (sessionId) payload.sessionId = sessionId
    return new Promise((res, rej) => {
      this.pending.set(id, { resolve: res, reject: rej })
      this.ws.send(JSON.stringify(payload))
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id)
          rej(new Error('CDP timeout: ' + method))
        }
      }, 30000)
    })
  }
}

async function fetchJson(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(url + ' → HTTP ' + res.status)
  return res.json()
}

async function main() {
  const chrome = CHROME_CANDIDATES.find((p) => existsSync(p))
  if (!chrome) throw new Error('找不到 Chrome/Edge，可用 CHROME_PATH 指定')
  const port = 9400 + Math.floor(Math.random() * 200)
  const profile = join(ROOT, 'temp', 'cdp-profile-' + port)
  mkdirSync(profile, { recursive: true })
  const proc = spawn(
    chrome,
    [
      '--headless=new',
      '--remote-debugging-port=' + port,
      '--user-data-dir=' + profile,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--hide-scrollbars',
      '--window-size=1280,900',
      ...(PROXY ? ['--proxy-server=' + PROXY] : []),
      'about:blank',
    ],
    { stdio: 'ignore' },
  )

  let version = null
  for (let i = 0; i < 60; i++) {
    try {
      version = await fetchJson('http://127.0.0.1:' + port + '/json/version')
      break
    } catch {
      await sleep(250)
    }
  }
  if (!version) {
    proc.kill()
    throw new Error('Chrome 远程调试端口未就绪（' + port + '）')
  }

  const target = await fetchJson('http://127.0.0.1:' + port + '/json/list').then((l) => l[0])
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true })
    ws.addEventListener('error', rej, { once: true })
  })
  const cdp = new Cdp(ws)
  await cdp.send('Page.enable')
  await cdp.send('Runtime.enable')
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1280, height: 900, deviceScaleFactor: 1, mobile: false,
  })
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: SCHEME }],
  })

  const report = []
  if (SESSION_PATH) {
    // 登录态：先落到同源，再把 Supabase 会话写进 localStorage（键名由 SDK 版本决定）
    const seed = JSON.parse(readFileSync(SESSION_PATH, 'utf8'))
    await cdp.send('Page.navigate', { url: BASE })
    for (let i = 0; i < 120; i++) {
      const st = await cdp.send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true })
      if (st.result.value === 'complete') break
      await sleep(250)
    }
    const expr = `(() => {
      const s = ${JSON.stringify(seed.session)};
      const keys = new Set(Object.keys(localStorage).filter((k) => k.startsWith('sb-') && k.endsWith('-auth-token')));
      keys.add(${JSON.stringify(seed.storageKey)});
      // 线上若把 Supabase 走同源代理（/supabase-api），SDK 的存储键会按站点主机名派生
      keys.add('sb-' + location.hostname.split('.')[0] + '-auth-token');
      for (const k of keys) localStorage.setItem(k, JSON.stringify(s));
      return [...keys];
    })()`
    const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true })
    console.log('注入登录态 → ' + JSON.stringify(r.result.value) + '  @' + BASE)
  }
  for (const route of ROUTES) {
    const url = BASE.replace(/\/$/, '') + route
    await cdp.send('Page.navigate', { url })
    // 等首屏渲染 + dev 首次编译：轮询 readyState 后再给字体/动画留一点时间
    for (let i = 0; i < 120; i++) {
      const st = await cdp.send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true })
      if (st.result.value === 'complete') break
      await sleep(250)
    }
    await sleep(WAIT)
    const res = await cdp.send('Runtime.evaluate', {
      expression: SCANNER,
      returnByValue: true,
      awaitPromise: false,
    })
    if (res.exceptionDetails) {
      report.push({ route, error: res.exceptionDetails.text })
      continue
    }
    const nat = await cdp.send('Runtime.evaluate', {
      expression: NATIVE_SCANNER,
      returnByValue: true,
      awaitPromise: false,
    })
    const native = nat.exceptionDetails ? [] : nat.result.value || []
    report.push({ route, ...res.result.value, native })
  }

  ws.close()
  proc.kill()

  const width = 78
  for (const r of report) {
    console.log('\n=== ' + r.route + '  [scheme=' + SCHEME + ']')
    if (r.error) { console.log('  扫描失败：' + r.error); continue }
    console.log(`   可见文本节点 ${r.seen} 个，达标 ${r.pass} 个，不达标 ${r.fails.length} 组`)
    for (const n of r.native || []) {
      const bad = n.ratio < n.need
      console.log(
        `   原生控件弹层 ${bad ? '✗' : '✓'} ${n.sel} [${n.kind}] 选项×${n.options}  ${n.fg} / ${n.bg}  ${n.ratio.toFixed(2)}:${n.need}  color-scheme=${n.scheme}`,
      )
    }
    if (!r.fails.length) continue
    if (DUMP_ALL) { console.log('   （--dump：全部节点已写入 JSON，略）'); continue }
    console.log('   ' + '选择器'.padEnd(52) + '文案'.padEnd(14) + '前景/背景'.padEnd(24) + '比值(需)')
    for (const f of r.fails) {
      const label = (f.sel.length > 50 ? f.sel.slice(0, 47) + '...' : f.sel).padEnd(width - 26)
      const txt = (f.text.length > 12 ? f.text.slice(0, 11) + '…' : f.text).padEnd(13)
      const both = (f.fg + ' / ' + f.bg).slice(0, 22).padEnd(23)
      console.log('   ' + label + ' ' + txt + ' ' + both + ' ' + f.ratio.toFixed(2) + ':' + f.need + (f.hits > 1 ? ' ×' + f.hits : ''))
    }
  }

  const fails = report.reduce((n, r) => n + (r.fails ? r.fails.length : 0), 0)
  const nativeFails = report.reduce(
    (n, r) => n + (r.native || []).filter((x) => x.ratio < x.need).length,
    0,
  )
  if (JSON_OUT) {
    mkdirSync(dirname(JSON_OUT), { recursive: true })
    writeFileSync(JSON_OUT, JSON.stringify({ scheme: SCHEME, base: BASE, report }, null, 2), 'utf8')
    console.log('\nJSON → ' + JSON_OUT)
  }
  console.log(
    '\n' + (fails + nativeFails ? `SCAN_FAIL  文本 ${fails} 组 / 原生控件 ${nativeFails} 组低于门槛` : 'SCAN_PASS  全部达标'),
  )
  process.exit(fails + nativeFails ? 1 : 0)
}

main().catch((e) => {
  console.error('SCAN_ERROR ' + e.message)
  process.exit(2)
})
