import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 로컬 Supabase site_url이 127.0.0.1:3000이라 dev 서버도 그 주소로 접속한다 — HMR 허용.
  allowedDevOrigins: ['127.0.0.1'],
};

export default nextConfig;
