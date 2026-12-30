import { useSyncExternalStore } from 'react';
import { dateKey, nextMidnight, systemClock } from '../../domain/clock.ts';

const LONGEST_WAIT_MS = 60_000;

const readToday = () => dateKey(systemClock.now());

/** 화면이 보이는 동안 자정 직후와 적어도 1분마다, 그리고 앱으로 돌아올 때마다 날짜를 다시 본다. */
function watchDate(check: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const watch = () => {
    clearTimeout(timer);
    check();
    if (document.visibilityState !== 'visible') return;
    const now = systemClock.now();
    const untilMidnight = nextMidnight(now).getTime() - now.getTime();
    timer = setTimeout(watch, Math.min(untilMidnight + 50, LONGEST_WAIT_MS));
  };
  watch();
  document.addEventListener('visibilitychange', watch);
  window.addEventListener('pageshow', watch);
  window.addEventListener('focus', watch);
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', watch);
    window.removeEventListener('pageshow', watch);
    window.removeEventListener('focus', watch);
  };
}

/** 오늘의 dateKey. 앱을 켜 둔 채 날짜가 바뀌면 다시 그린다. */
export const useToday = (): string => useSyncExternalStore(watchDate, readToday);
