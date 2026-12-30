import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'wouter';
import { getCard } from '../../domain/cards.ts';
import type { Reading } from '../../domain/reading.ts';
import { READINGS_MAX } from '../../storage/schema.ts';
import { listReadings, type Store, type StoreSnapshot } from '../../storage/store.ts';
import { InstallNotice } from '../../ui/components/InstallNotice.tsx';
import { Title } from '../../ui/components/Title.tsx';
import { focusTitle } from '../../ui/focusTitle.ts';
import { formatDate } from '../../ui/formatDate.ts';
import { TITLES, titleOf } from '../../ui/titles.ts';
import { useStore } from '../../ui/useStore.ts';
import { DeleteDialog } from './DeleteDialog.tsx';
import styles from './HistoryScreen.module.css';
import { ReadingSummary } from './ReadingSummary.tsx';

const PAGE_SIZE = 50;

const pathOf = ({ id }: Reading) => `/reading/${id}`;

/** 같은 날 만든 기록을 가려 낼 짧은 이름. 질문은 길거나 서로 같을 수 있다. */
const cardNames = ({ cards }: Reading) =>
  cards.map(({ cardId }) => titleOf(getCard(cardId)!)).join(', ');

/** 뒤로 왔을 때도 떠날 때만큼 보인다. 그사이 새 기록이 위에 쌓였어도 열었던 기록은 꼭 들어 있다. */
function initialCount(readings: readonly Reading[]): number {
  // leftBy는 useNavigationFocus가, shownCount는 이 화면이 적는다.
  const left = history.state as { leftBy?: string; shownCount?: number } | null;
  const opened = readings.findIndex((reading) => `#${pathOf(reading)}` === left?.leftBy);
  return Math.max(left?.shownCount ?? PAGE_SIZE, opened + 1);
}

/** 저장한 리딩을 최신순으로 보여 주고, 다시 열거나 지운다. 저장하지 못한 리딩도 맨 위에 있어 다시 찾을 수 있다. */
export function HistoryScreen({ store }: { store: Store }) {
  const snapshot = useStore(store);
  const readings = listReadings(snapshot);
  const [count, setCount] = useState(() => initialCount(readings));
  const [asking, setAsking] = useState<Reading | 'all' | null>(null);
  const list = useRef<HTMLUListElement>(null);

  /** 항목에 초점을 둔다. 마지막 항목보다 뒤면 마지막 항목, 항목이 없으면 제목 */
  function focusItem(index: number) {
    const items = list.current?.children ?? [];
    const link = items[Math.min(index, items.length - 1)]?.querySelector('a');
    if (!link) {
      focusTitle();
      return;
    }
    // 이미 다 보이는 항목이면 화면을 움직이지 않는다.
    link.focus({ preventScroll: true });
    link.scrollIntoView({ block: 'nearest' });
  }

  function showMore() {
    const next = count + PAGE_SIZE;
    history.replaceState({ ...history.state, shownCount: next }, '');
    flushSync(() => setCount(next));
    focusItem(count);
  }

  function remove(target: Reading | 'all'): boolean {
    const index = target === 'all' ? 0 : readings.findIndex(({ id }) => id === target.id);
    let isDone = false;
    flushSync(() => {
      isDone = target === 'all' ? store.deleteAllReadings() : store.deleteReading(target.id);
      if (isDone) setAsking(null);
    });
    if (isDone) focusItem(index);
    return isDone;
  }

  if (readings.length === 0) {
    return (
      <>
        <Title of={TITLES.history} />
        <div className={styles.empty}>
          <p>보여 줄 기록이 없어요. 카드를 뽑으면 여기에 모여요.</p>
          <Link href="/" className="button primary">
            오늘의 카드 뽑기
          </Link>
        </div>
        <div className={`paper ${styles.install}`}>
          <InstallNotice />
        </div>
      </>
    );
  }

  return (
    <>
      <Title of={TITLES.history} />
      <div className={styles.about}>
        <p role="status">기록 {readings.length.toLocaleString('ko')}개</p>
        <button type="button" onClick={() => setAsking('all')}>
          모두 지우기
        </button>
        <Remarks snapshot={snapshot} />
      </div>
      <ul ref={list} className={styles.list}>
        {readings.slice(0, count).map((reading) => (
          <li key={reading.id}>
            <Link href={pathOf(reading)} className={styles.open}>
              <ReadingSummary reading={reading} />
            </Link>
            <button type="button" className={styles.delete} onClick={() => setAsking(reading)}>
              <span className="visually-hidden">
                {formatDate(reading.dateKey)} {cardNames(reading)} 기록
              </span>{' '}
              지우기
            </button>
          </li>
        ))}
      </ul>
      {count < readings.length && (
        <div className={styles.more}>
          <p>
            {readings.length.toLocaleString('ko')}개 가운데 {count.toLocaleString('ko')}개를 보고 있어요.
          </p>
          <button type="button" onClick={showMore}>
            더 보기
          </button>
        </div>
      )}
      {asking && (
        <DeleteDialog
          target={asking}
          snapshot={snapshot}
          onCancel={() => setAsking(null)}
          onDelete={() => remove(asking)}
        />
      )}
    </>
  );
}

/** 저장되지 않는 기록과 얼마 남지 않은 자리를 목록 위에서 한 번만 알린다. */
function Remarks({ snapshot }: { snapshot: StoreSnapshot }) {
  const { mode, unsaved, slotsLeft } = snapshot;
  const isAllUnsaved = unsaved.length === listReadings(snapshot).length;
  // 열면 UnsavedNotice에 저장 버튼이 있는 경우. 저장하지 않기로 한 기록에는 없다.
  const canSave =
    mode === 'normal' && slotsLeft !== 0 && unsaved.every(({ status }) => status !== 'declined');
  return (
    <>
      {unsaved.length > 0 && (
        <p>
          {isAllUnsaved ? '이 기록은' : `맨 위의 기록 ${unsaved.length}개는`} 저장되지 않아요. 새로고침하거나
          창을 닫으면 사라져요.
          {canSave && ' 기록을 열면 저장 버튼이 있어요.'}
        </p>
      )}
      {slotsLeft !== null && (
        <p>
          기록은 {READINGS_MAX.toLocaleString('ko')}개까지 저장할 수 있어요. 남은 자리는 {slotsLeft}개예요.
          {slotsLeft === 0 && ' 새 결과를 저장하려면 오래된 기록을 지워야 해요.'}
        </p>
      )}
    </>
  );
}
