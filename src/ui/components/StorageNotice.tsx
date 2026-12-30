import { useState } from 'react';
import { flushSync } from 'react-dom';
import { dateKey } from '../../domain/clock.ts';
import type { Store, StoreNotice } from '../../storage/store.ts';
import { focusTitle } from '../focusTitle.ts';
import { formatDate } from '../formatDate.ts';
import { TITLES } from '../titles.ts';
import { useStore } from '../useStore.ts';
import { Dialog } from './Dialog.tsx';
import { Notice } from './Notice.tsx';

const MESSAGES: Record<StoreNotice, string> = {
  corrupt:
    '저장된 기록을 읽을 수 없어서 새로 시작했어요. 원본은 이 기기에 따로 보관했어요.',
  'invalid-records':
    '읽을 수 없는 기록만 빼고 열었어요. 원본은 이 기기에 따로 보관했어요.',
  blocked: '브라우저가 이 앱의 저장을 막고 있어요. 창을 닫으면 기록이 사라져요.',
  'backup-failed':
    '저장된 기록에 문제가 있어서 원본을 그대로 두었어요. 지금부터 만드는 기록은 창을 닫으면 사라져요.',
  'migration-failed':
    '예전 기록을 새 형식으로 바꾸지 못해서 원본을 그대로 두었어요. 지금부터 만드는 기록은 창을 닫으면 사라져요.',
  'newer-schema':
    '저장된 기록이 이 앱보다 새로운 버전이라 열 수 없어요. 앱을 업데이트해 주세요. 기록은 지우지 않았어요.',
};

/** 저장된 기록을 여는 동안 생긴 일. app.tsx가 모든 화면의 맨 위에 하나만 둔다. */
export function StorageNotice({ store }: { store: Store }) {
  const { mode, notice, oldestBackupAt } = useStore(store);
  const [isAsking, setIsAsking] = useState(false);
  if (!notice) return null;

  const stopAsking = () => setIsAsking(false);
  function discardBackup() {
    flushSync(() => {
      stopAsking();
      store.discardOldestBackup();
    });
    // 대화상자가 닫히면 초점은 안내의 버튼으로 돌아간다. 문제가 풀려 그 버튼도 사라졌으면 제목으로 옮긴다.
    if (document.activeElement === document.body) focusTitle();
  }

  return (
    <Notice tone={mode === 'normal' ? 'info' : 'error'}>
      <p>{MESSAGES[notice]}</p>
      {oldestBackupAt && (
        <div className="actions">
          <button type="button" onClick={() => setIsAsking(true)}>
            가장 오래된 백업을 지우고 계속
          </button>
        </div>
      )}
      {oldestBackupAt && isAsking && (
        <Dialog title={TITLES.discardBackup} onCancel={stopAsking}>
          <p>
            {formatDate(dateKey(new Date(oldestBackupAt)))}에 보관한 백업을 지우고, 그 자리에 지금의
            원본을 보관해요. 지운 백업은 되살릴 수 없어요.
          </p>
          <div className="actions">
            <button type="button" onClick={stopAsking}>
              취소
            </button>
            <button type="button" className="danger" onClick={discardBackup}>
              지우고 계속
            </button>
          </div>
        </Dialog>
      )}
    </Notice>
  );
}
