import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 로컬 Supabase site_url이 127.0.0.1:3000이라 dev 서버도 그 주소로 접속한다 — HMR 허용.
  allowedDevOrigins: ['127.0.0.1'],
  // 한도는 multipart 경계·헤더까지 포함한 본문 전체에 걸린다. 학생 명단 파일을 1MB까지 받으려면 기본값 1MB로는 모자란다.
  experimental: { serverActions: { bodySizeLimit: '2mb' } },
  // 양식 파일은 import하지 않고 실행 중에 읽으므로 배포 번들에 직접 포함시킨다.
  outputFileTracingIncludes: { '/settings/student-import-template': ['./docs/templates/*.xlsx'] },
  // 서비스 워커를 고치면 브라우저가 옛 파일을 쓰지 않고 바로 새 파일을 받게 한다.
  async headers() {
    return [{ source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] }];
  },
};

export default nextConfig;
