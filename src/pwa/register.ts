import { registerSW } from 'virtual:pwa-register';

const CHECK_INTERVAL_MS = 60 * 60 * 1000;

/**
 * - none: 이 화면을 맡은 서비스 워커가 없음. 설치하는 중이거나, 지원하지 않거나, 막혀 있음
 * - ready: 화면에 필요한 파일이 모두 기기에 있어 오프라인에서도 열림
 * - waiting: 새 버전을 받아 두었고 사용자가 누르기를 기다림
 * - replaced: 다른 탭이 업데이트해서 새 버전의 워커가 맡았고, 이 화면만 옛 버전임
 */
export type PwaState = 'none' | 'ready' | 'waiting' | 'replaced';

export interface Pwa {
  subscribe(listener: () => void): () => void;
  getSnapshot(): PwaState;
  /** waiting일 때 새 버전으로 바꾸고 이 탭을 새로고침한다. 다른 탭은 replaced가 된다. */
  update(): void;
}

/** 저장소를 막은 브라우저에서는 접근만 해도 예외가 날 수 있다. */
function workerContainer(): ServiceWorkerContainer | undefined {
  try {
    return navigator.serviceWorker;
  } catch {
    return undefined;
  }
}

/** load 이벤트 뒤에 서비스 워커를 등록하고 그 상태를 알려 준다. 앱에서 한 번만 부른다. */
export function registerPwa(): Pwa {
  const container = workerContainer();
  const listeners = new Set<() => void>();
  let state: PwaState = container?.controller ? 'ready' : 'none';
  let isAccepted = false;

  function change(next: PwaState) {
    state = next;
    listeners.forEach((listener) => listener());
  }

  container?.addEventListener('controllerchange', () => {
    if (isAccepted) location.reload();
    // 맡은 워커가 없던 화면의 첫 변화는 최초 설치다.
    else change(state === 'none' ? 'ready' : 'replaced');
  });

  const activateWaiting = registerSW({
    onNeedRefresh: () => change('waiting'),
    // 넘기지 않으면 플러그인이 누르지 않은 탭까지 새로고침한다.
    onNeedReload: () => {},
    onRegisteredSW(_url, registration) {
      const check = () => {
        // 오프라인이면 실패한다. 다음 차례에 다시 확인한다.
        if (document.visibilityState === 'visible') registration?.update().catch(() => {});
      };
      document.addEventListener('visibilitychange', check);
      setInterval(check, CHECK_INTERVAL_MS);
    },
  });

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => state,
    update() {
      isAccepted = true;
      void activateWaiting();
    },
  };
}
