import { APP_NAME } from '../src/config.ts';
import { expect, test } from './fixtures.ts';

test('하위 경로에서 앱이 뜬다', async ({ page }) => {
  await page.goto('./');
  await expect(page).toHaveURL(/\/sub\/path\/$/);
  await expect(page).toHaveTitle(`오늘의 카드 - ${APP_NAME}`);
  await expect(page.getByRole('heading', { level: 1, name: '오늘의 카드' })).toBeVisible();
});
