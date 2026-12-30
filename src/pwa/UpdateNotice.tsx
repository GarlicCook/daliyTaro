import { useSyncExternalStore } from 'react';
import type { Store } from '../storage/store.ts';
import { Notice } from '../ui/components/Notice.tsx';
import { useStore } from '../ui/useStore.ts';
import type { Pwa } from './register.ts';
import styles from './UpdateNotice.module.css';

/** 새 버전이 있다는 안내. 누르기 전에는 화면을 바꾸지 않는다. app.tsx가 모든 화면의 맨 위에 하나만 둔다. */
export function UpdateNotice({ pwa, store }: { pwa: Pwa; store: Store }) {
  const state = useSyncExternalStore(pwa.subscribe, pwa.getSnapshot);
  const { unsaved } = useStore(store);
  if (state !== 'waiting' && state !== 'replaced') return null;

  // 고르던 세 장은 새로고침해도 남지만, 메모리에만 있는 결과는 사라진다.
  // 기록이 가득 차서 넣지 못한 오늘의 카드는 그날 동안 다시 볼 수 있다.
  const losesReading = unsaved.some(
    ({ reading, status }) =>
      reading.kind === 'three-card' || status === 'failed' || status === 'memory',
  );
  const isWaiting = state === 'waiting';
  const action = isWaiting ? '업데이트' : '새로고침';
  return (
    <Notice>
      <div className={styles.row}>
        <p>{isWaiting ? '새 버전이 있어요.' : '다른 창에서 업데이트했어요.'}</p>
        <button type="button" onClick={isWaiting ? pwa.update : () => location.reload()}>
          {action}
        </button>
      </div>
      {losesReading && <p>{action}하면 저장되지 않은 결과가 사라져요.</p>}
    </Notice>
  );
}
