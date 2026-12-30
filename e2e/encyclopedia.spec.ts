import type { Page } from '@playwright/test';
import type { CardText, Content } from '../src/content/load.ts';
import { expect, test } from './fixtures.ts';
import { heading } from './locators.ts';

const DESKTOP = { width: 1280, height: 800 };

const jumpLink = (page: Page, section: string) =>
  page.getByRole('navigation', { name: '구역 바로 가기' }).getByRole('link', { name: section });
const cardLink = (page: Page, name: string) =>
  page.getByRole('main').getByRole('link', { name, exact: true });
const scrollTop = (page: Page) => page.evaluate(() => window.scrollY);

/** 뒤로 가서, 떠날 때의 스크롤 위치(±50px)와 누른 카드의 초점이 돌아왔는지 본다. */
async function expectReturn(page: Page, name: string, left: number) {
  await page.goBack();
  await expect(heading(page)).toHaveText('카드 도감');
  await expect(cardLink(page, name)).toBeFocused();
  await expect(cardLink(page, name)).toBeInViewport({ ratio: 0.5 });
  // 늦게 온 그림이 줄을 밀어내면 처음에는 맞던 위치가 어긋난다.
  await page.waitForLoadState('networkidle');
  expect(Math.abs((await scrollTop(page)) - left)).toBeLessThanOrEqual(50);
}

test('다섯 구역에 78장이 있고, 끝까지 스크롤하면 그림이 모두 보인다', async ({ page }) => {
  await page.goto('./#/cards');
  for (const [section, count] of [
    ['메이저', 22],
    ['완드', 14],
    ['컵', 14],
    ['소드', 14],
    ['펜타클', 14],
  ] as const) {
    await expect(jumpLink(page, section)).toBeVisible();
    await expect(page.getByRole('region', { name: section }).getByRole('img')).toHaveCount(count);
  }

  const pictures = page.getByRole('img');
  await expect(pictures).toHaveCount(78);
  for (const picture of await pictures.all()) await picture.scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      pictures.evaluateAll(
        (images: HTMLImageElement[]) => images.filter((image) => image.naturalWidth > 0).length,
      ),
    )
    .toBe(78);
  const attributes = await page
    .locator('img')
    .evaluateAll((images) =>
      images.map((image) =>
        ['width', 'height', 'loading'].map((name) => image.getAttribute(name)).join(' '),
      ),
    );
  expect(attributes).toEqual(Array(78).fill('560 960 lazy'));
});

test('구역 링크는 키보드로 그 구역의 제목으로 가고, 제목이 위의 띠에 가리지 않는다', async ({
  page,
}) => {
  await page.goto('./#/cards');
  const historyLength = () => page.evaluate(() => history.length);
  const entries = await historyLength();
  for (const size of [page.viewportSize()!, DESKTOP]) {
    await page.setViewportSize(size);
    for (const section of ['펜타클', '메이저', '소드']) {
      await jumpLink(page, section).focus();
      await page.keyboard.press('Enter');
      const title = page.getByRole('heading', { level: 2, name: section });
      await expect(title).toBeFocused();
      const bar = (await page.getByRole('navigation', { name: '구역 바로 가기' }).boundingBox())!;
      const { y } = (await title.boundingBox())!;
      expect(y).toBeGreaterThanOrEqual(bar.y + bar.height);
      expect(y).toBeLessThan(bar.y + bar.height + 60);
    }
    await expect(page).toHaveURL(/#\/cards$/);
  }
  // 구역을 옮긴 만큼 뒤로 가기를 눌러야 하면 안 된다.
  expect(await historyLength()).toBe(entries);

  // 다음 Tab은 그 구역의 첫 카드로 간다. 그 카드를 열었다가 돌아와도 자리를 지킨다.
  await page.keyboard.press('Tab');
  await expect(cardLink(page, '소드 에이스')).toBeFocused();
  const left = await scrollTop(page);
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText('소드 에이스');
  await expect(heading(page)).toBeFocused();
  await expectReturn(page, '소드 에이스', left);
});

test('카드를 열면 두 방향의 일곱 문장이 나오고, 뒤로 가면 스크롤과 초점이 열었던 카드로 돌아온다', async ({
  page,
}) => {
  await page.addInitScript(() => {
    addEventListener('hashchange', () => Object.assign(window, { scrollYOnLeave: scrollY }));
  });
  const response = page.waitForResponse(/\/cups-[^/]+\.json$/);
  await page.goto('./#/cards');
  const { upright, reversed } = ((await (await response).json()) as Content)['cups-07'] as CardText;
  await cardLink(page, '컵 7').scrollIntoViewIfNeeded();
  const left = await scrollTop(page);
  expect(left).toBeGreaterThan(1000);
  await cardLink(page, '컵 7').click();

  await expect(heading(page)).toHaveText('컵 7');
  await expect(heading(page)).toBeFocused();
  expect(await scrollTop(page)).toBe(0);
  await expect(page.getByText('Seven of Cups')).toHaveAttribute('lang', 'en');
  const main = page.getByRole('main');
  const sectionOf = (title: string) =>
    main.locator('section', { has: page.locator(`:scope > :is(h2, h3):text-is("${title}")`) });
  const expectTexts = async ({ general, topics, positions }: CardText['upright']) => {
    for (const [title, text] of [
      ['전반', general],
      ['연애', topics.love],
      ['일', topics.work],
      ['금전', topics.money],
      ['과거', positions.past],
      ['현재', positions.present],
      ['미래', positions.future],
    ] as const) {
      await expect(sectionOf(title).getByRole('paragraph')).toHaveText(text);
    }
  };
  const side = (name: string) =>
    page.getByRole('radiogroup', { name: '카드 방향' }).getByRole('radio', { name });

  await expect(side('정방향')).toBeChecked();
  await expect(main.getByRole('img')).toHaveAccessibleName('컵 7');
  await expectTexts(upright);

  await side('정방향').focus();
  await page.keyboard.press('ArrowRight');
  await expect(side('역방향')).toBeChecked();
  await expect(main.getByRole('img')).toHaveAccessibleName('컵 7, 역방향');
  await expect(main.getByRole('img')).toHaveCSS('transform', 'matrix(-1, 0, 0, -1, 0, 0)');
  await expectTexts(reversed);

  // 글을 나중에 받는 화면으로 돌아와도 맨 아래의 링크까지 스크롤된다.
  const about = page.getByRole('link', { name: '앱 정보' });
  await about.click();
  await expect(heading(page)).toHaveText('앱 정보');
  await page.goBack();
  await expect(heading(page)).toHaveText('컵 7');
  await expect(about).toBeFocused();
  await expect(about).toBeInViewport({ ratio: 1 });

  await page.evaluate(() => window.scrollTo(0, 100));
  await expectReturn(page, '컵 7', left);
  // 떠나는 화면이 먼저 도감의 위치로 스크롤되어 한순간 보이면 안 된다.
  expect(await page.evaluate('scrollYOnLeave')).toBe(100);
});
