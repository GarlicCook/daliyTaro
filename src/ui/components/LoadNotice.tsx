import { focusTitle } from '../focusTitle.ts';
import styles from './LoadNotice.module.css';
import { Notice } from './Notice.tsx';

/** 풀이를 받는 동안의 안내 */
export function Loading({ className = '' }: { className?: string }) {
  return (
    <p className={`${styles.loading} ${className}`} role="status">
      풀이를 불러오고 있어요.
    </p>
  );
}

interface LoadFailureProps {
  /** 다시 시도해도 풀리지 않고 앱을 새로 열어야 하는 실패 */
  needsReload: boolean;
  onRetry: () => void;
  onReload?: () => void;
}

/** 풀이를 받지 못했다는 안내와 할 수 있는 일 */
export function LoadFailure({
  needsReload,
  onRetry,
  onReload = () => location.reload(),
}: LoadFailureProps) {
  function retry() {
    onRetry();
    // 누른 버튼이 사라진다.
    focusTitle({ preventScroll: true });
  }

  return (
    <Notice tone="error">
      <p>
        {needsReload
          ? '풀이 파일을 찾지 못했어요. 앱이 새 버전으로 바뀌었을 수 있으니 새로고침해 주세요.'
          : '풀이를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.'}
      </p>
      <div className="actions">
        <button type="button" className="primary" onClick={needsReload ? onReload : retry}>
          {needsReload ? '새로고침' : '다시 시도'}
        </button>
      </div>
    </Notice>
  );
}
