import type { Page } from '@playwright/test';

export const heading = (page: Page) => page.getByRole('heading', { level: 1 });

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

/** 앞에서 place번째에 놓인 카드. 1부터 센다. */
export const deckCard = (page: Page, place: number) =>
  page.getByRole('button', { name: new RegExp(`^뒤집힌 카드 ${place} / 78`) });
