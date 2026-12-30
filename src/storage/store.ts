import { type Clock, dateKey, systemClock } from '../domain/clock.ts';
import { appendDailyDraw, type DailyDraw, decideDaily } from '../domain/daily.ts';
import { shuffleDeck } from '../domain/deck.ts';
import { cryptoRandom, type RandomSource } from '../domain/random.ts';
import { createReading, type Reading } from '../domain/reading.ts';
import { type Migration, MIGRATIONS, openDocument, schemaVersionOf } from './migrations.ts';
import {
  BACKUP_PREFIX,
  isReading,
  READINGS_MAX,
  STORE_KEY,
  type StorageArea,
  type StoreData,
} from './schema.ts';

const BACKUPS_MAX = 3;
const NEARLY_FULL = 1900;

/** normal: 기기에 저장. memory와 read-only: 저장된 원본을 건드리지 않고 이 탭의 메모리에서만 동작 */
export type StoreMode = 'normal' | 'memory' | 'read-only';

/**
 * 저장된 문서를 여는 동안 생긴 일. 화면은 값마다 안내 하나를 띄운다.
 * - corrupt: 읽을 수 없는 문서를 백업하고 빈 기록으로 시작함 (normal)
 * - invalid-records: 문서를 백업하고 잘못된 기록만 뺌 (normal)
 * - blocked: localStorage에 접근할 수 없음 (memory)
 * - backup-failed: 백업이 이미 3건이거나 백업을 저장하지 못함 (memory). discardOldestBackup으로 풀 수 있음
 * - migration-failed: 옛 버전 문서를 바꾸지 못함 (memory)
 * - newer-schema: 앱보다 높은 버전의 문서 (read-only)
 */
export type StoreNotice =
  | 'corrupt'
  | 'invalid-records'
  | 'blocked'
  | 'backup-failed'
  | 'migration-failed'
  | 'newer-schema';

/**
 * - saved: 기기에 저장함
 * - full: 기록이 2,000건이라 저장하지 않음. 가장 오래된 기록을 지워도 되는지 물어야 함
 * - failed: 저장하려 했으나 실패함
 * - memory: 메모리나 읽기 전용 모드라 저장하지 않음
 */
export type SaveStatus = 'saved' | 'full' | 'failed' | 'memory';

/** 저장하지 못해 이 탭이 열려 있는 동안만 볼 수 있는 기록. declined: 사용자가 저장하지 않기로 함 */
export interface UnsavedReading {
  reading: Reading;
  status: Exclude<SaveStatus, 'saved'> | 'declined';
}

export interface StoreSnapshot {
  mode: StoreMode;
  notice: StoreNotice | null;
  /** 저장하지 못한 것까지 포함한다. decideDaily에 그대로 넘긴다. */
  dailyDraws: readonly DailyDraw[];
  /** 최신순. normal이면 기기에 저장한 것만, 아니면 unsaved의 기록도 들어 있다. */
  readings: readonly Reading[];
  /** 최신순 */
  unsaved: readonly UnsavedReading[];
  /** 1,900건부터 남은 자리 수, 그 전에는 null */
  slotsLeft: number | null;
  /** notice가 backup-failed일 때 가장 오래된 백업의 시각(ISO UTC). 지울 백업이 없으면 null */
  oldestBackupAt: string | null;
}

export interface Store {
  subscribe(listener: () => void): () => void;
  getSnapshot(): StoreSnapshot;
  /** 오늘의 카드. 오늘 이미 뽑았으면 그 카드를 돌려준다. 저장 결과는 snapshot.unsaved에서 readingId로 찾는다. */
  drawDaily(providerId: string): DailyDraw;
  /**
   * 기록을 저장한다. 저장하지 못한 기록은 snapshot.unsaved에 남는다. 이미 저장한 id면 아무것도 바꾸지 않는다.
   * replaceId는 지워도 된다고 사용자가 동의한 기록의 id. 그 기록이 아직 가장 오래된 기록일 때만 지우고,
   * 그사이 다른 기록으로 바뀌었으면 다시 full을 돌려준다. 자리가 나 있으면 지우지 않고 저장한다.
   */
  addReading(reading: Reading, replaceId?: string): SaveStatus;
  /** full인 기록을 저장하지 않기로 한 답. 화면을 옮겨 다녀도 다시 묻지 않도록 기억하고, 기록은 이 탭에 남긴다. */
  declineSaving(id: string): void;
  /** 지우지 못하면 아무것도 바꾸지 않고 false. dailyDraws는 남으므로 같은 날 다시 뽑을 수 없다. */
  deleteReading(id: string): boolean;
  deleteAllReadings(): boolean;
  /** 사용자가 동의했을 때만 부른다. 가장 오래된 백업을 지우고 원본을 백업한 뒤 기기 저장으로 돌아간다. */
  discardOldestBackup(): void;
}

export interface StoreOptions {
  /** 접근만 해도 예외가 날 수 있어 함수로 받는다. */
  area?: () => StorageArea;
  clock?: Clock;
  random?: RandomSource;
  migrations?: readonly Migration[];
}

/** 지금 볼 수 있는 모든 기록. 저장하지 못해 이 탭에만 있는 것이 맨 앞에 모여 있다. */
export function listReadings({ mode, readings, unsaved }: StoreSnapshot): readonly Reading[] {
  return mode === 'normal' ? [...unsaved.map(({ reading }) => reading), ...readings] : readings;
}

export function findReading(snapshot: StoreSnapshot, id: string): Reading | undefined {
  return listReadings(snapshot).find((reading) => reading.id === id);
}

/** 설치된 앱이면 브라우저가 기록을 알아서 지우지 않도록 요청한다. 거절되어도 저장은 그대로 된다. */
function requestPersistence() {
  if (!window.matchMedia?.('(display-mode: standalone)').matches) return;
  navigator.storage?.persist().catch(() => {});
}

/** 만드는 순간 저장된 문서를 열므로 앱에서 한 번만 만든다. */
export function createStore({
  area = () => localStorage,
  clock = systemClock,
  random = cryptoRandom,
  migrations = MIGRATIONS,
}: StoreOptions = {}): Store {
  const listeners = new Set<() => void>();

  /** 마지막으로 읽거나 쓴 원문. undefined면 읽은 적이 없음 */
  let text: string | null | undefined;
  let mode: StoreMode = 'normal';
  let notice: StoreNotice | null = null;
  /** 원문을 고쳐 쓴 까닭. 다른 탭의 변경을 읽은 뒤에도 안내가 남도록 따로 둔다. */
  let repaired: 'corrupt' | 'invalid-records' | null = null;
  /** 저장된 내용. normal이 아니면 메모리에서만 바뀌는 사본 */
  let stored: StoreData = { dailyDraws: [], readings: [] };
  let unsaved: readonly UnsavedReading[] = [];
  /** 다음에 쓰기가 성공할 때 함께 저장된다. */
  let unsavedDraws: readonly DailyDraw[] = [];
  let persistenceRequested = false;

  const allDraws = () => unsavedDraws.reduce(appendDailyDraw, stored.dailyDraws);

  function takeSnapshot(): StoreSnapshot {
    const { readings } = stored;
    return {
      mode,
      notice,
      dailyDraws: allDraws(),
      readings:
        mode === 'normal' ? readings : [...unsaved.map(({ reading }) => reading), ...readings],
      unsaved,
      slotsLeft:
        mode === 'normal' && readings.length >= NEARLY_FULL
          ? Math.max(READINGS_MAX - readings.length, 0)
          : null,
      oldestBackupAt:
        notice === 'backup-failed'
          ? (backupKeys()[0]?.slice(BACKUP_PREFIX.length) ?? null)
          : null,
    };
  }

  function emit() {
    snapshot = takeSnapshot();
    listeners.forEach((listener) => listener());
  }

  /** 오래된 것부터 */
  function backupKeys(): string[] {
    try {
      const storage = area();
      return Array.from({ length: storage.length }, (_, index) => storage.key(index) ?? '')
        .filter((key) => key.startsWith(BACKUP_PREFIX))
        .sort();
    } catch {
      return [];
    }
  }

  /** 원문이 백업에 있으면 true. 같은 원문은 다시 백업하지 않는다. */
  function backUp(original: string): boolean {
    try {
      const keys = backupKeys();
      if (keys.some((key) => area().getItem(key) === original)) return true;
      if (keys.length >= BACKUPS_MAX) return false;
      // 같은 시각의 백업이 이미 있으면 덮어쓰지 않고 1ms씩 미룬다.
      const keyAt = (time: number) => BACKUP_PREFIX + new Date(time).toISOString();
      let time = clock.now().getTime();
      while (keys.includes(keyAt(time))) time += 1;
      area().setItem(keyAt(time), original);
      return true;
    } catch {
      return false;
    }
  }

  function write(readings: readonly Reading[]): boolean {
    const data = { dailyDraws: allDraws(), readings };
    const next = JSON.stringify({ schemaVersion: schemaVersionOf(migrations), ...data });
    try {
      area().setItem(STORE_KEY, next);
    } catch {
      return false;
    }
    text = next;
    stored = data;
    unsavedDraws = [];
    return true;
  }

  /** 원문을 백업한 뒤에만 읽어 낸 내용으로 바꿔 쓴다. 백업하지 못하면 원문을 그대로 두고 메모리에서 이어 간다. */
  function repair(original: string) {
    if (backUp(original)) {
      mode = 'normal';
      notice = repaired;
      write(stored.readings);
    } else {
      mode = 'memory';
      notice = 'backup-failed';
    }
  }

  function open(original: string | null) {
    const { status, data } = openDocument(original, migrations);
    stored = data;
    unsavedDraws = unsavedDraws.filter((draw) => !decideDaily(draw.dateKey, data.dailyDraws));
    switch (status) {
      case 'newer-schema':
        mode = 'read-only';
        notice = status;
        break;
      case 'migration-failed':
        mode = 'memory';
        notice = status;
        break;
      case 'corrupt':
      case 'invalid-records':
        repaired = status;
        repair(original!);
        break;
      default:
        mode = 'normal';
        notice = repaired;
        if (status === 'migrated') write(stored.readings);
    }
  }

  /** 저장된 문서가 마지막으로 본 것과 다르면 다시 연다. 모든 판정과 쓰기 직전에 부른다. */
  function sync(): boolean {
    let current: string | null;
    try {
      current = area().getItem(STORE_KEY);
    } catch {
      const changed = notice !== 'blocked';
      text = undefined;
      mode = 'memory';
      notice = 'blocked';
      return changed;
    }
    if (current === text) return false;
    text = current;
    open(current);
    return true;
  }

  function refresh() {
    if (sync()) emit();
  }

  /** sync 바로 뒤에 부른다. */
  function add(reading: Reading, replaceId?: string): SaveStatus {
    const { readings } = stored;
    const hasRoom = readings.length < READINGS_MAX;
    let status: SaveStatus;
    if (mode !== 'normal') {
      status = 'memory';
    } else if (hasRoom || readings.at(-1)!.id === replaceId) {
      status = write([reading, ...(hasRoom ? readings : readings.slice(0, -1))])
        ? 'saved'
        : 'failed';
    } else {
      // 기록은 넣지 못해도 오늘의 카드를 뽑은 사실은 저장한다.
      status = unsavedDraws.length === 0 || write(readings) ? 'full' : 'failed';
    }

    unsaved = unsaved.filter((item) => item.reading.id !== reading.id);
    if (status !== 'saved') {
      unsaved = [{ reading, status }, ...unsaved];
    } else if (!persistenceRequested) {
      persistenceRequested = true;
      requestPersistence();
    }
    return status;
  }

  function keepOnly(isKept: (reading: Reading) => boolean): boolean {
    sync();
    const readings = stored.readings.filter(isKept);
    let done = true;
    if (mode !== 'normal') {
      stored = { ...stored, readings };
    } else if (readings.length < stored.readings.length) {
      done = write(readings);
    }
    if (done) unsaved = unsaved.filter(({ reading }) => isKept(reading));
    emit();
    return done;
  }

  sync();
  let snapshot = takeSnapshot();

  return {
    subscribe(listener) {
      if (listeners.size === 0) window.addEventListener('storage', refresh);
      listeners.add(listener);
      // 듣고 있지 않던 사이에 다른 탭이 바꾼 것을 따라잡는다.
      refresh();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) window.removeEventListener('storage', refresh);
      };
    },

    getSnapshot: () => snapshot,

    drawDaily(providerId) {
      sync();
      const now = clock.now();
      let draw = decideDaily(dateKey(now), allDraws());
      if (!draw) {
        const card = shuffleDeck(random)[0]!;
        const reading = createReading(
          { kind: 'daily', question: null, cards: [{ ...card, position: null }], providerId },
          now,
          random,
        );
        draw = {
          dateKey: reading.dateKey,
          card,
          drawnAt: reading.createdAt,
          readingId: reading.id,
        };
        unsavedDraws = [...unsavedDraws, draw];
        add(reading);
      }
      emit();
      return draw;
    },

    addReading(reading, replaceId) {
      // 여기서 막지 않으면 다음에 열 때 잘못된 기록으로 걸러져 사라진다.
      if (!isReading(reading)) throw new TypeError('저장할 수 없는 형식의 기록입니다.');
      sync();
      const isSaved =
        mode === 'normal' && stored.readings.some(({ id }) => id === reading.id);
      const status = isSaved ? 'saved' : add(reading, replaceId);
      emit();
      return status;
    },

    declineSaving(id) {
      unsaved = unsaved.map((item) =>
        item.reading.id === id ? { ...item, status: 'declined' } : item,
      );
      emit();
    },

    deleteReading: (id) => keepOnly((reading) => reading.id !== id),
    deleteAllReadings: () => keepOnly(() => false),

    discardOldestBackup() {
      sync();
      if (notice === 'backup-failed') {
        const [oldest] = backupKeys();
        try {
          if (oldest) area().removeItem(oldest);
        } catch {
          // 지우지 못했으면 아래에서 백업이 다시 실패해 메모리 모드에 머문다.
        }
        repair(text!);
        // 메모리에서 만든 기록을 이어서 저장한다. 먼저 만든 것부터 넣어 최신순을 지킨다.
        if (mode === 'normal') unsaved.toReversed().forEach(({ reading }) => add(reading));
      }
      emit();
    },
  };
}
