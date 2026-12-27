// 알림 표시 전용 서비스 워커. 캐시·오프라인 처리는 하지 않는다.
self.addEventListener('push', (event) => {
  const { title, body } = event.data.json();
  event.waitUntil(self.registration.showNotification(title, { body, icon: '/icon-192.png' }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openApp());
});

// 출석 화면이 이미 열려 있으면 그 창으로 가고(입력 중인 내용 유지), 아니면 새로 연다.
async function openApp() {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const opened = windows.find((client) => new URL(client.url).pathname === '/');
  await (opened ? opened.focus() : self.clients.openWindow('/'));
}
