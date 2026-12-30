import { type ReactNode, useId, useLayoutEffect, useRef } from 'react';
import { titleOf, type TitleText } from '../titles.ts';
import styles from './Dialog.module.css';

interface DialogProps {
  title: TitleText;
  /** Esc를 눌렀을 때. 취소 버튼에도 같은 함수를 넘긴다. */
  onCancel: () => void;
  /** 설명과 버튼. 첫 버튼이 초점을 받으므로 되돌릴 수 없는 동작은 뒤에 둔다. */
  children: ReactNode;
}

/** 답을 고르기 전에는 뒤 화면을 쓸 수 없는 물음. 그리면 열리고 치우면 닫히며, 초점은 열기 전 자리로 돌아간다. */
export function Dialog({ title, onCancel, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // 문서에서 빠지기 전에 닫아야 브라우저가 초점을 돌려준다. useEffect는 빠진 뒤에 정리된다.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <div className={styles.content}>
        <h2 id={titleId}>{titleOf(title)}</h2>
        {children}
      </div>
    </dialog>
  );
}
