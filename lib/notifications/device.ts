// 이 브라우저의 푸시 구독. 서비스 워커를 등록한 적이 없으면 끝나지 않는 navigator.serviceWorker.ready 대신 getRegistration을 쓴다.
export async function getDeviceSubscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration('/');
  return (await registration?.pushManager?.getSubscription()) ?? null;
}

const DETACH_TIMEOUT_MS = 2000;

// 로그아웃용: 이 기기의 구독을 끊고 서버에서 지울 endpoint를 돌려준다. 실패하거나 오래 걸려도 로그아웃을 막지 않는다.
export async function detachDeviceSubscription(): Promise<string | undefined> {
  const detach = async () => {
    const subscription = await getDeviceSubscription();
    // 푸시 서비스 응답은 기다리지 않는다. 실패해도 서버 행이 지워지면 발송되지 않는다.
    subscription?.unsubscribe().catch((e) => console.error('알림 구독 해제 실패:', e));
    return subscription?.endpoint;
  };
  const timeout = new Promise<undefined>((resolve) => setTimeout(resolve, DETACH_TIMEOUT_MS));

  try {
    return await Promise.race([detach(), timeout]);
  } catch (e) {
    console.error('알림 구독 확인 실패:', e);
    return undefined;
  }
}
