import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ★ web-push 走 Node 原生 https/加密模块：声明为外部包，避免被打包（Next 16 / Turbopack）
  serverExternalPackages: ["web-push"],
  async headers() {
    return [
      {
        // ★ Service Worker 必须每次校验更新，绝不长缓存
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        // ★ 2026-12-18：robots.txt 是 122 字节的静态文件，但 12h 内被取了 742 次
        //   （其中 701 次来自同一个伪装 Mac Chrome/114 的 UA，走 Range 请求）。
        //   明确给出长 s-maxage，避免边缘按 must-revalidate 回源校验。
        source: "/robots.txt",
        headers: [
          { key: "Cache-Control", value: "public, s-maxage=86400, stale-while-revalidate=604800" },
        ],
      },
    ];
  },
};

export default nextConfig;
