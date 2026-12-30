import type { Page } from '@playwright/test';
import type { CardText, Content } from '../src/content/load.ts';
import { threeCardReadings } from '../src/storage/fixtures.ts';
import { expect, test } from './fixtures.ts';
import { button, heading } from './locators.ts';
import { fixDeck } from './random.ts';
import { documentWith, openWith, readStore } from './storage.ts';

// 해석 파일 하나만 기다리도록 메이저 카드만 뽑는다.
const FOOL = { cardId: 'major-00', reversed: true };
const STAR = { cardId: 'major-17', reversed: false };
const WORLD = { cardId: 'major-21', reversed: false };

const at = (time: string) => new Date(`${time}+09:00`);
const drawButton = (page: Page) => button(page, '카드 뽑기');
const picture = (page: Page, name: string) => page.getByRole('img', { name, exact: true });

async function draw(page: Page, card: typeof FOOL, from = drawButton(page)) {
  await fixDeck(page, ([top]) => top!.cardId === card.cardId && top!.reversed === card.reversed);
  await from.click();
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(at('2026-12-25T10:00:00'));
});

test('뽑으면 역방향 그림과 이름, 전반, 연애, 일, 금전이 나오고, 새로고침해도 같은 카드다', async ({
  page,
}) => {
  const response = page.waitForResponse(/\/major-[^/]+\.json$/);
  await page.goto('./');
  await draw(page, FOOL);
  await expect(drawButton(page)).toHaveCount(0);
  await expect(heading(page)).toBeFocused();
  await expect(page.locator('[aria-live="polite"]')).toHaveText('뽑은 카드는 바보, 역방향이에요.');

  const content = (await (await response).json()) as Content;
  const { general, topics } = (content[FOOL.cardId] as CardText).reversed;
  const expectReading = async () => {
    const card = page.getByRole('article');
    for (const text of [general, topics.love, topics.work, topics.money]) {
      await expect(card.getByText(text)).toBeVisible();
    }
    await expect(card.getByText('역방향', { exact: true })).toBeVisible();
    await expect(picture(page, '바보, 역방향')).toBeVisible();
    // 180도 회전
    await expect(picture(page, '바보, 역방향')).toHaveCSS('transform', 'matrix(-1, 0, 0, -1, 0, 0)');
  };
  await expectReading();

  await page.reload();
  await expectReading();
  await expect(drawButton(page)).toHaveCount(0);
  const { dailyDraws, readings } = await readStore(page);
  expect(dailyDraws).toHaveLength(1);
  expect(readings).toHaveLength(1);
  expect(readings[0]).toMatchObject({ kind: 'daily', dateKey: '2026-12-25', cards: [FOOL] });
});

test('자정이 지나면 카드는 그대로 두고 알리며, 누르면 새 날짜의 카드를 뽑는다', async ({ page }) => {
  await page.clock.install({ time: at('2026-12-25T23:30:00') });
  await page.goto('./');
  // PC가 바빠도 뽑기 전에 자정이 지나지 않게 시계를 멈춰 둔다.
  await page.clock.pauseAt(at('2026-12-25T23:59:50'));
  await draw(page, FOOL);
  await expect(picture(page, '바보, 역방향')).toBeVisible();
  await expect(page.getByText('날짜가 바뀌었어요.')).toHaveCount(0);

  await page.clock.runFor(20_000);
  await expect(page.getByText('날짜가 바뀌었어요.')).toBeVisible();
  await expect(picture(page, '바보, 역방향')).toBeVisible();
  await expect(page.getByText('2026년 12월 25일')).toBeVisible();

  await draw(page, STAR, button(page, '새 카드 뽑기'));
  await expect(picture(page, '별')).toBeVisible();
  await expect(heading(page)).toBeFocused();
  await expect(page.getByText('2026년 12월 26일')).toBeVisible();
  await expect(picture(page, '바보, 역방향')).toHaveCount(0);
  await expect(page.getByText('날짜가 바뀌었어요.')).toHaveCount(0);
  const { dailyDraws } = await readStore(page);
  expect(dailyDraws.map(({ dateKey }) => dateKey)).toEqual(['2026-12-25', '2026-12-26']);
});

test('시계를 되돌리면 그 날짜에 뽑은 카드가 보이고, 뽑은 적 없는 날짜면 뽑을 수 있다', async ({
  page,
}) => {
  await page.goto('./');
  await draw(page, FOOL);
  await expect(picture(page, '바보, 역방향')).toBeVisible();

  const openAt = async (time: string) => {
    await page.clock.setFixedTime(at(time));
    await page.reload();
  };
  await openAt('2026-12-26T10:00:00');
  await draw(page, STAR);
  await expect(picture(page, '별')).toBeVisible();

  await openAt('2026-12-25T10:00:00');
  await expect(picture(page, '바보, 역방향')).toBeVisible();
  await expect(drawButton(page)).toHaveCount(0);

  await openAt('2026-12-20T10:00:00');
  await draw(page, WORLD);
  await expect(picture(page, '세계')).toBeVisible();
  expect((await readStore(page)).dailyDraws).toHaveLength(3);
});

test('두 탭에서 뽑아도 같은 카드다', async ({ page, context }) => {
  const other = await context.newPage();
  for (const tab of [page, other]) {
    await tab.goto('./');
    await expect(drawButton(tab)).toBeVisible();
  }
  await draw(page, FOOL);
  await expect(picture(page, '바보, 역방향')).toBeVisible();
  await draw(other, STAR);
  await expect(picture(other, '바보, 역방향')).toBeVisible();
  expect((await readStore(other)).readings).toHaveLength(1);
});

// 동작 줄이기 설정에서 뒤집지 않는 것은 a11y.spec.ts가 본다.
test('새로 뽑을 때만 520ms 동안 뒤집고, 다시 열면 앞면이 바로 보인다', async ({ page }) => {
  /** 카드에 걸린 회전의 길이. 끝난 뒤에도 남아 있어 언제 물어도 같다. */
  const turns = () =>
    page.getByRole('article').evaluate((card) =>
      card
        .getAnimations({ subtree: true })
        .filter((each) => each instanceof CSSAnimation && each.animationName.includes('turn'))
        .map((each) => each.effect!.getTiming().duration),
    );
  await page.goto('./');
  await draw(page, FOOL);
  await expect(picture(page, '바보, 역방향')).toBeVisible();
  expect(await turns()).toEqual([520]);
  await expect(page.getByRole('heading', { name: '전반' })).toBeVisible();

  await page.reload();
  await expect(picture(page, '바보, 역방향')).toBeVisible();
  expect(await turns()).toEqual([]);
});

// 설치된 앱에서 권하지 않는 것은 history.spec.ts가 본다.
test('홈 화면 추가는 기록이 없을 때만 권하고, 정보 화면에는 기록이 있어도 있다', async ({ page }) => {
  const invitation = page.getByText('홈 화면에 추가해 쓰는 편이 좋아요');
  await page.goto('./');
  await expect(invitation).toBeVisible();
  await draw(page, FOOL);
  await expect(picture(page, '바보, 역방향')).toBeVisible();
  await expect(invitation).toHaveCount(0);

  await page.clock.setFixedTime(at('2026-12-26T10:00:00'));
  await page.reload();
  await expect(drawButton(page)).toBeVisible();
  await expect(invitation).toHaveCount(0);

  await page.goto('./#/about');
  await expect(invitation).toBeVisible();
});

// 저장소가 막혔거나, 쓰기만 실패하거나, 새로운 버전이거나, 파손된 것은 history.spec.ts가 본다.
test.describe('저장할 수 없을 때', () => {
  test('백업이 가득 찼으면 확인을 받은 뒤에만 가장 오래된 백업을 지우고 이어 간다', async ({
    page,
  }) => {
    const backup = (day: number) => `daliytaro:store:corrupt:2026-12-${day}T03:00:00.000Z`;
    await openWith(page, {
      'daliytaro:store': '{',
      [backup(20)]: 'a',
      [backup(21)]: 'b',
      [backup(22)]: 'c',
    });
    const backups = () =>
      page.evaluate(() =>
        Object.entries({ ...localStorage })
          .filter(([key]) => key.startsWith('daliytaro:store:corrupt:'))
          .map(([, text]) => text as string)
          .sort(),
      );
    await draw(page, FOOL);
    await expect(page.getByText('이 결과는 저장되지 않아요.')).toBeVisible();

    const open = button(page, '가장 오래된 백업을 지우고 계속');
    await open.click();
    const dialog = page.getByRole('dialog', { name: '백업을 지울까요?' });
    await expect(dialog).toContainText('2026년 12월 20일');
    await button(page, '취소').click();
    await expect(dialog).toHaveCount(0);
    await expect(open).toBeFocused();
    expect(await backups()).toEqual(['a', 'b', 'c']);

    await open.click();
    await button(page, '지우고 계속').click();
    await expect(open).toHaveCount(0);
    await expect(heading(page)).toBeFocused();
    await expect(page.getByText('이 결과는 저장되지 않아요.')).toHaveCount(0);
    await expect(picture(page, '바보, 역방향')).toBeVisible();
    expect(await backups()).toEqual(['b', 'c', '{']);
    expect((await readStore(page)).readings).toHaveLength(1);
  });

  test.describe('기록이 2,000건이면', () => {
    const question = (page: Page) =>
      page.getByText('가장 오래된 기록(2024년 3월 1일, 세 장 뽑기)을 지우고 저장할까요?');

    test.beforeEach(async ({ page }) => {
      const readings = threeCardReadings(2000);
      readings[1999]!.dateKey = '2024-03-01';
      await openWith(page, { 'daliytaro:store': documentWith({ readings }) });
      await draw(page, FOOL);
      await expect(question(page)).toBeVisible();
      await expect(picture(page, '바보, 역방향')).toBeVisible();
    });

    test('저장하지 않기로 하면 기록은 그대로이고, 오늘의 카드는 남으며 다시 묻지 않는다', async ({
      page,
    }) => {
      await button(page, '저장하지 않기').click();
      await expect(question(page)).toHaveCount(0);
      await expect(heading(page)).toBeFocused();
      await page.getByRole('link', { name: '도감' }).click();
      await page.getByRole('link', { name: '오늘' }).click();
      await expect(picture(page, '바보, 역방향')).toBeVisible();
      await expect(question(page)).toHaveCount(0);

      await page.reload();
      await expect(picture(page, '바보, 역방향')).toBeVisible();
      const { dailyDraws, readings } = await readStore(page);
      expect(dailyDraws).toHaveLength(1);
      expect(readings).toHaveLength(2000);
      expect(readings.at(-1)!.id).toBe('reading-0');
      expect(readings[0]!.kind).toBe('three-card');
    });

    test('지우고 저장하면 알려 준 기록 하나만 바뀐다', async ({ page }) => {
      await button(page, '지우고 저장').click();
      await expect(question(page)).toHaveCount(0);
      await expect(heading(page)).toBeFocused();
      const { readings } = await readStore(page);
      expect(readings).toHaveLength(2000);
      expect(readings[0]).toMatchObject({ kind: 'daily', cards: [FOOL] });
      expect(readings.at(-1)!.id).toBe('reading-1');
    });
  });
});
