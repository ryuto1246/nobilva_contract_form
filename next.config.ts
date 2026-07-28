import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pdfkit を bundler の外に置く。理由 2 つ:
  //   1. 内蔵フォントデータ (Helvetica.afm 等) を fs.readFileSync('js/data/...')
  //      で動的に読むため、Turbopack にバンドルされると相対パスが /ROOT/ 起点
  //      になり ENOENT (ローカル dev で発生)。
  //   2. Vercel の function 化時にもトレーサが .afm を検知できず同じ ENOENT。
  // external 指定なら real node_modules から require され、両問題を回避。
  serverExternalPackages: ["pdfkit"],
};

export default nextConfig;
