import type { MetadataRoute } from 'next';

// iOS는 홈 화면에 추가한 standalone 앱에서만 웹 푸시를 받을 수 있다.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: '교회 출석 관리',
    short_name: '출석 관리',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
