import type { ReactNode } from 'react';
import styles from './Notice.module.css';

interface NoticeProps {
  /** error는 하려던 일이 되지 않았을 때 */
  tone?: 'info' | 'error';
  /** 문장은 p, 버튼은 className="actions"인 div에 넣는다. */
  children: ReactNode;
}

/** 쓰는 도중에 생긴 일을 알리는 안내. 나타나는 순간 화면 낭독기가 읽는다. */
export function Notice({ tone = 'info', children }: NoticeProps) {
  const isError = tone === 'error';
  return (
    <div
      className={isError ? `${styles.notice} ${styles.error}` : styles.notice}
      role={isError ? 'alert' : 'status'}
    >
      {children}
    </div>
  );
}
