import { useSyncExternalStore } from 'react';
import type { Store, StoreSnapshot } from '../storage/store.ts';

/** 저장소의 현재 상태. 이 탭이나 다른 탭이 저장소를 바꾸면 다시 그린다. */
export function useStore(store: Store): StoreSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
