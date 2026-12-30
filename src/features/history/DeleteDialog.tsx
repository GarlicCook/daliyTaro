import { useState } from 'react';
import type { Reading } from '../../domain/reading.ts';
import { listReadings, type StoreSnapshot } from '../../storage/store.ts';
import { Dialog } from '../../ui/components/Dialog.tsx';
import { Notice } from '../../ui/components/Notice.tsx';
import { TITLES } from '../../ui/titles.ts';
import { ReadingSummary } from './ReadingSummary.tsx';

interface DeleteDialogProps {
  target: Reading | 'all';
  snapshot: StoreSnapshot;
  onCancel: () => void;
  /** 지우지 못했으면 false. 그때는 물음을 닫지 않고 알린다. */
  onDelete: () => boolean;
}

/** 지우기 전에 무엇을 잃는지 알리고 묻는다. */
export function DeleteDialog({ target, snapshot, onCancel, onDelete }: DeleteDialogProps) {
  const [failures, setFailures] = useState(0);
  const { mode, unsaved } = snapshot;
  const readings = listReadings(snapshot);
  const isAll = target === 'all';
  const targets = isAll ? readings : [target];
  // 메모리에서만 동작할 때는 기기에 저장된 원본을 바꾸지 않는다.
  const staysOnDevice = (reading: Reading) =>
    mode !== 'normal' && !unsaved.some((item) => item.reading.id === reading.id);

  function confirm() {
    if (!onDelete()) setFailures((count) => count + 1);
  }

  return (
    <Dialog title={isAll ? TITLES.deleteAllReadings : TITLES.deleteReading} onCancel={onCancel}>
      {isAll ? (
        <p>기록 {readings.length.toLocaleString('ko')}개를 모두 지워요.</p>
      ) : (
        <p>
          <ReadingSummary reading={target} />
        </p>
      )}
      <p>
        {!targets.every(staysOnDevice) && '지운 기록은 되살릴 수 없어요. '}
        {targets.some(staysOnDevice) &&
          '이 기기에 저장된 원본은 바꾸지 않으므로, 원본에 있는 기록은 앱을 다시 열면 또 보일 수 있어요. '}
        {targets.some(({ kind }) => kind === 'daily') &&
          '오늘의 카드는 기록에서 지워도 같은 날 다시 뽑을 수 없어요.'}
      </p>
      {failures > 0 && (
        // 다시 눌러 또 실패해도 화면 낭독기가 읽도록 새로 그린다.
        <Notice key={failures} tone="error">
          <p>이 기기에 저장된 내용을 바꾸지 못해서 지우지 못했어요. 기록은 그대로 있어요.</p>
        </Notice>
      )}
      <div className="actions">
        <button type="button" onClick={onCancel}>
          취소
        </button>
        <button type="button" className="danger" onClick={confirm}>
          {isAll ? '모두 지우기' : '지우기'}
        </button>
      </div>
    </Dialog>
  );
}
