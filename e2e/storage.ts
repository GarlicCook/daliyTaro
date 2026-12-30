import type { Page } from '@playwright/test';
import type { StoreData } from '../src/storage/schema.ts';

export const STORE_KEY = 'daliytaro:store';

export const documentWith = (data: Partial<StoreData>) =>
  JSON.stringify({ schemaVersion: 1, dailyDraws: [], readings: [], ...data });

export const readStore = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)!) as StoreData, STORE_KEY);

/** 저장된 내용을 넣고 화면 하나를 새로 연다. */
export async function openWith(page: Page, items: Record<string, string>, hash = '') {
  await page.goto('./ATTRIBUTION.txt');
  await page.evaluate((entries) => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, items);
  await page.goto(`./${hash}`);
}

/** 다음에 여는 화면부터 두 저장소에 접근만 해도 예외가 난다. */
export const blockStorage = (page: Page) =>
  page.addInitScript(() => {
    for (const name of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, name, {
        get: () => {
          throw new DOMException('접근 거부', 'SecurityError');
        },
      });
    }
  });

/** 다음에 여는 화면부터 읽을 수는 있고 쓰기만 실패한다. */
export const failSaving = (page: Page) =>
  page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('용량 초과', 'QuotaExceededError');
    };
  });
