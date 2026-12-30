import { parseJson } from '../parseJson.ts';
import { isObject, parseData, type StoreData } from './schema.ts';

/**
 * 한 버전 위의 문서를 돌려준다. 예외를 던지면 원본을 그대로 두고 메모리 모드가 되므로,
 * 잘못된 기록 하나 때문에 던지지 않는다. 잘못된 기록은 이전이 끝난 뒤에 걸러진다.
 */
export type Migration = (old: Record<string, unknown>) => Record<string, unknown>;

/** 첫 항목이 버전 1을 2로, 다음 항목이 2를 3으로 바꾼다. 항목을 더하면 앱의 버전도 하나 오른다. */
export const MIGRATIONS: readonly Migration[] = [];

export const schemaVersionOf = (migrations: readonly Migration[]) => migrations.length + 1;

export const SCHEMA_VERSION = schemaVersionOf(MIGRATIONS);

export interface OpenedDocument {
  /**
   * - ready: 그대로 쓸 수 있음
   * - migrated: 옛 버전을 최신 버전으로 바꿈
   * - corrupt: JSON이나 봉투 형식이 틀려 읽지 못함
   * - invalid-records: 잘못된 기록을 뺌
   * - newer-schema: 앱보다 높은 버전이라 읽지 않음
   * - migration-failed: 옛 버전을 바꾸다 예외가 남
   */
  status:
    | 'ready'
    | 'migrated'
    | 'corrupt'
    | 'invalid-records'
    | 'newer-schema'
    | 'migration-failed';
  /** 읽은 내용. 읽지 못했으면 비어 있다. */
  data: StoreData;
}

const EMPTY: StoreData = { dailyDraws: [], readings: [] };

/** 저장된 원문을 읽는다. null은 저장한 적이 없다는 뜻이다. */
export function openDocument(
  text: string | null,
  migrations: readonly Migration[],
): OpenedDocument {
  if (text === null) return { status: 'ready', data: EMPTY };

  const document = parseJson(text);
  if (!isObject(document)) return { status: 'corrupt', data: EMPTY };
  const version = document.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { status: 'corrupt', data: EMPTY };
  }

  const latest = schemaVersionOf(migrations);
  if (version > latest) return { status: 'newer-schema', data: EMPTY };

  let migrated: Record<string, unknown>;
  try {
    migrated = migrations.slice(version - 1).reduce((old, step) => step(old), document);
  } catch {
    return { status: 'migration-failed', data: EMPTY };
  }

  const parsed = parseData(migrated);
  if (!parsed) return { status: 'corrupt', data: EMPTY };
  if (!parsed.allValid) return { status: 'invalid-records', data: parsed.data };
  return { status: version < latest ? 'migrated' : 'ready', data: parsed.data };
}
