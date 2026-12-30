export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

/** 기기 시간대로 본 달력 날짜, YYYY-MM-DD */
export function dateKey(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** 기기 시간대에서 다음 날짜가 시작하는 순간. 서머타임 때문에 자정이 없는 날이면 그날의 첫 순간이다. */
export function nextMidnight(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
}
