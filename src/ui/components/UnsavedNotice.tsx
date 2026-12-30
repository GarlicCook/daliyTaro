import type { Store } from '../../storage/store.ts';
import { focusTitle } from '../focusTitle.ts';
import { formatDate } from '../formatDate.ts';
import { TITLES } from '../titles.ts';
import { useStore } from '../useStore.ts';
import { Notice } from './Notice.tsx';

interface UnsavedNoticeProps {
  store: Store;
  readingId: string;
}

/** 결과 하나를 저장하지 못한 까닭과, 지금 저장할 수 있으면 그 방법. 저장한 결과면 아무것도 없다. */
export function UnsavedNotice({ store, readingId }: UnsavedNoticeProps) {
  const { mode, readings, unsaved, slotsLeft } = useStore(store);
  const item = unsaved.find(({ reading }) => reading.id === readingId);
  if (!item || item.status === 'declined') return null;

  if (mode !== 'normal') {
    return (
      <Notice>
        <p>이 결과는 저장되지 않아요. 새로고침하거나 창을 닫으면 사라져요.</p>
      </Notice>
    );
  }

  const { reading, status } = item;
  // 오늘의 카드는 기록에 넣지 않아도 그날 동안 다시 볼 수 있다.
  const lossWarning = reading.kind === 'three-card' && (
    <p>저장하지 않으면 이 결과는 새로고침하거나 창을 닫을 때 사라져요.</p>
  );

  if (status === 'full' && slotsLeft === 0) {
    const oldest = readings.at(-1)!;
    const replaceOldest = () => {
      // 그사이 가장 오래된 기록이 바뀌었으면 바뀐 기록으로 다시 묻는다.
      if (store.addReading(reading, oldest.id) !== 'full') focusTitle({ preventScroll: true });
    };
    const decline = () => {
      store.declineSaving(reading.id);
      focusTitle({ preventScroll: true });
    };
    return (
      <Notice>
        <p>
          기록이 가득 찼어요. 가장 오래된 기록({formatDate(oldest.dateKey)},{' '}
          {oldest.kind === 'daily' ? TITLES.daily : TITLES.spread})을 지우고 저장할까요?
        </p>
        {lossWarning}
        <div className="actions">
          <button type="button" onClick={decline}>
            저장하지 않기
          </button>
          <button type="button" onClick={replaceOldest}>
            지우고 저장
          </button>
        </div>
      </Notice>
    );
  }

  // 저장에 실패했거나, 저장하지 못한 뒤에 자리가 났다.
  const save = () => {
    // 또 실패하면 버튼이 남으므로 초점도 그대로 둔다.
    if (store.addReading(reading) !== 'failed') focusTitle({ preventScroll: true });
  };
  const hasFailed = status === 'failed';
  return (
    <Notice tone={hasFailed ? 'error' : 'info'}>
      {hasFailed ? (
        <p>이 기기에 저장하지 못했어요. 새로고침하거나 창을 닫으면 이 결과가 사라져요.</p>
      ) : (
        <>
          <p>이제 이 결과를 기록에 저장할 수 있어요.</p>
          {lossWarning}
        </>
      )}
      <div className="actions">
        <button type="button" onClick={save}>
          {hasFailed ? '다시 저장' : '저장'}
        </button>
      </div>
    </Notice>
  );
}
