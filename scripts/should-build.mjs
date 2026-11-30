// Vercel「Ignored Build Step」判定（被 vercel.json 的 ignoreCommand 调用）
//
// ★ 语义（Vercel 的约定，与直觉相反，务必记住）：
//     退出码 0  → 【跳过构建】
//     退出码 1  → 【执行构建】
//   这也是官方推荐命令 `git diff --quiet HEAD^ HEAD` 的用法：
//   有差异时 git diff 返回 1 → 构建；无差异返回 0 → 跳过。
//
// 为什么需要它（2026-11-05 实测）：
//   一次部署约 130–205 MB，而 Vercel Hobby 的部署存储只有 10 GB、
//   Fluid Active CPU 只有 4h（滚动 30 天，超了会暂停项目）。
//   改文档 / 改测试 / 改断言这类提交完全不需要重新构建，却各占一份存储和一次构建。
//
// 判定：只要碰了构建输入，就构建；只碰文档、脚本、测试说明，就跳过。
//
// ★ 比较区间（2026-11-30 修正）：
//   优先用 Vercel 注入的 VERCEL_GIT_PREVIOUS_SHA（上一次部署的提交）与 HEAD 比较。
//   原因：一次 push 可能包含多个提交，只比 `HEAD^ HEAD` 时，若最后一个提交只改文档，
//   前面改代码的提交会被漏判 → 跳过构建 → 线上不更新。
//   边界处理：
//     · 变量为空 / 未设置      → 回退 `HEAD^ HEAD`（与旧行为完全一致）
//     · 变量存在但无法解析     → 首次部署、force push、浅克隆等，回退 `HEAD^ HEAD`
//     · 没有 HEAD^（首次提交） → 无法取 diff → 构建
//     · diff 为空（同一提交重部署）→ 构建
//     · diff 命令本身失败      → 构建
import { execFileSync } from 'node:child_process'

/** 触发构建的路径（其余一律跳过） */
const BUILD_INPUTS = [
  /^src\//,
  /^public\//,
  /^next\.config\.(ts|js|mjs|cjs)$/,
  /^package\.json$/,
  /^package-lock\.json$/,
  /^vercel\.json$/,
  /^\.vercelignore$/, // 影响哪些文件被上传 —— 改它必须重建
  /^scripts\/(should-build|strip-deploy-maps)\.mjs$/, // 部署期脚本
  /^postcss\.config\./, // 样式管线
  /^tsconfig\.json$/,
]

/** 枚举本次提交改动的文件；测试时可用 SHOULD_BUILD_FILES 注入 */
function changedFiles() {
  const injected = process.env.SHOULD_BUILD_FILES
  if (injected !== undefined) {
    return injected.split(',').map((s) => s.trim()).filter(Boolean)
  }

  // 优先与「上一次部署的提交」比较，覆盖一次 push 多提交的情况
  const prev = (process.env.VERCEL_GIT_PREVIOUS_SHA || '').trim()
  if (prev) {
    if (canResolve(prev)) {
      try {
        const files = listDiff(prev)
        // diff 为空 = 与上次部署是同一个提交（例如手工 Redeploy）：保守构建
        return files.length ? files : null
      } catch {
        return null // 保守构建
      }
    }
    console.log(
      `[should-build] VERCEL_GIT_PREVIOUS_SHA=${prev} 无法解析（首次部署/force push/浅克隆）→ 回退 HEAD^ HEAD`,
    )
  }

  // 回退：与旧行为一致，只比较最后一次提交。
  // 没有 HEAD^（首次提交）等 → 抛错 → 返回 null → 必须构建。
  try {
    return listDiff('HEAD^')
  } catch {
    return null
  }
}

/** git 调用统一入口（execFileSync 不走 shell，避免 SHA 拼接引发注入/转义问题） */
function git(args) {
  // stderr 一并捕获：首次部署没有 HEAD^ 时 git 会报 fatal，属于预期分支，不往构建日志里喷
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

/** 该提交对象在当前仓库能否解析（force push 后旧 SHA 可能已不存在） */
function canResolve(sha) {
  try {
    git(['cat-file', '-e', `${sha}^{commit}`])
    return true
  } catch {
    return false
  }
}

/** 列出 base..HEAD 改动的文件 */
function listDiff(base) {
  return git(['diff', '--name-only', base, 'HEAD'])
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
}

const files = changedFiles()
if (!files) {
  console.log('[should-build] 无可比较差异或取不到 diff（首次提交/同提交重部署）→ 构建')
  process.exit(1)
}

const hits = files.filter((f) => BUILD_INPUTS.some((re) => re.test(f)))
if (hits.length) {
  console.log(`[should-build] 构建：${hits.length} 个构建输入变动，例如 ${hits.slice(0, 3).join(', ')}`)
  process.exit(1)
}

console.log(`[should-build] 跳过：${files.length} 个文件均非构建输入（${files.slice(0, 3).join(', ')}${files.length > 3 ? ' …' : ''}）`)
process.exit(0)
