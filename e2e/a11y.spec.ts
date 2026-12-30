// 뒤로 가면 열었던 기록이 초점을 받는 것은 history.spec.ts의 첫 테스트가, 도감의 카드는 encyclopedia.spec.ts가 본다.
import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { threeCardReadings } from '../src/storage/fixtures.ts';
import { expect, test } from './fixtures.ts';
import { button, deckCard } from './locators.ts';
import { fixDeck } from './random.ts';
import { blockStorage, documentWith, openWith, STORE_KEY } from './storage.ts';

const LONG_QUESTION = '가'.repeat(200);
const CRASH = '일부러 낸 오류';

const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true });

/** 다음에 여는 화면부터 새 버전을 받아 둔 서비스 워커가 있는 것처럼 보인다. */
const fakeUpdate = (page: Page) =>
  page.addInitScript(() => {
    const waiting = Object.assign(new EventTarget(), {
      state: 'installed',
      scriptURL: new URL('sw.js', location.href).href,
    });
    const registration = Object.assign(new EventTarget(), { waiting });
    const container = Object.assign(new EventTarget(), { register: async () => registration });
    Object.defineProperty(navigator, 'serviceWorker', { value: container });
  });

async function openDeck(page: Page) {
  await page.getByRole('textbox', { name: '질문' }).fill(LONG_QUESTION);
  await button(page, '카드 고르기').click();
}

/** 가장 긴 내용으로 화면을 하나씩 열고, 글이 다 나오면 그 이름을 내놓는다. 쓰는 테스트는 CRASH를 허용해야 한다. */
async function* openScreens(page: Page) {
  const readings = threeCardReadings(2000, LONG_QUESTION);
  readings[0]!.cards = [
    { cardId: 'major-10', reversed: true, position: 'past' },
    { cardId: 'pentacles-13', reversed: false, position: 'present' },
    { cardId: 'major-12', reversed: true, position: 'future' },
  ];
  await page.clock.setFixedTime(new Date('2026-12-25T10:00:00+09:00'));
  await openWith(page, { [STORE_KEY]: documentWith({ readings }) });
  await expect(button(page, '카드 뽑기')).toBeVisible();
  yield '오늘의 카드, 뽑기 전';

  await fixDeck(page, ([top]) => top!.cardId === 'major-10' && top!.reversed);
  await button(page, '카드 뽑기').click();
  await expect(page.getByRole('img', { name: '운명의 수레바퀴, 역방향' })).toBeVisible();
  await expect(heading(page, '금전')).toBeVisible();
  await expect(button(page, '지우고 저장')).toBeVisible();
  yield '오늘의 카드, 역방향이고 기록이 가득 참';

  await page.clock.setFixedTime(new Date('2026-12-26T10:00:00+09:00'));
  await page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')));
  await expect(button(page, '새 카드 뽑기')).toBeVisible();
  yield '오늘의 카드, 날짜가 바뀜';

  await page.goto('./#/spread');
  await button(page, '카드 고르기').click();
  await expect(page.getByText('질문을 적어야 카드를 고를 수 있어요.')).toBeVisible();
  yield '세 장, 빈 질문';

  await openDeck(page);
  for (const place of [1, 28]) await deckCard(page, place).click();
  await expect(page.getByText('한 장 더 고르면 볼 수 있어요.')).toBeVisible();
  yield '세 장, 고르는 중';

  await page.goto('./#/reading/reading-1999');
  await expect(page.getByRole('radiogroup', { name: '주제' })).toBeVisible();
  await expect(page.getByRole('img', { name: '운명의 수레바퀴, 역방향' })).toBeVisible();
  yield '풀이';

  await page.goto('./#/history');
  await expect(button(page, '더 보기')).toBeVisible();
  yield '기록';

  await page.getByRole('listitem').getByRole('button').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  yield '기록, 지우기 확인';

  await button(page, '취소').click();
  await page.goto('./#/cards');
  await expect(page.getByRole('main').getByRole('img')).toHaveCount(78);
  yield '도감';

  await page.goto('./#/cards/major-10');
  await page.getByRole('radio', { name: '역방향' }).check();
  await expect(heading(page, '미래')).toBeVisible();
  yield '카드, 역방향';

  await page.goto('./#/about');
  await expect(heading(page, '글꼴')).toBeVisible();
  yield '앱 정보';

  await page.goto('./#/cards/none');
  await expect(heading(page, '없는 화면이에요')).toBeVisible();
  yield '없는 카드';

  await blockStorage(page);
  await fakeUpdate(page);
  await page.reload();
  await page.goto('./#/');
  await expect(page.getByRole('alert')).toContainText('저장을 막고 있어요');
  await expect(button(page, '업데이트')).toBeVisible();
  yield '오늘의 카드, 저장과 업데이트 안내';

  await button(page, '카드 뽑기').click();
  await page.evaluate((message) => {
    Array.prototype.toSorted = () => {
      throw new Error(message);
    };
  }, CRASH);
  await page.goto('./#/history');
  await expect(heading(page, '화면을 열지 못했어요')).toBeVisible();
  await expect(button(page, '업데이트')).toBeVisible();
  await page.getByText('오류 정보').click();
  yield '멈춘 화면';
}

/** 화면 옆으로 넘친 요소. 덱의 카드는 덱 안에서 스크롤되므로 뺀다. */
const findOverflow = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    const found = scrollWidth > clientWidth ? [`페이지 ${scrollWidth}px`] : [];
    for (const element of document.querySelectorAll('body *:not([role=group] *)')) {
      const { left, right } = element.getBoundingClientRect();
      if (left < 0 || right > clientWidth) {
        found.push(`${element.localName}.${element.className} ${left}~${right}`);
      }
    }
    return found;
  });

/** 다른 것에 덮이지 않고 실제로 눌리는 곳이 44×44px보다 작은 버튼, 링크, 입력칸 */
const findSmallTargets = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector('dialog[open]') ?? document;
    const targets = root.querySelectorAll('a[href], button, summary, textarea, label:has(input)');
    const small = [...targets].flatMap((target) => {
      target.scrollIntoView({ block: 'center', inline: 'center' });
      const { left, top, width, height } = target.getBoundingClientRect();
      const isHit = (x: number, y: number) => target.contains(document.elementFromPoint(x, y));
      // 덱의 카드는 오른쪽이 다음 카드에 덮이므로 왼쪽 끝부터 잰다. 44px 안에는 정수 좌표가 늘 44개 있다.
      const isLargeEnough = [0, 11, 22, 33, 43].every(
        (step) =>
          isHit(Math.ceil(left) + step, top + height / 2) &&
          isHit(left + Math.min(22, width / 2), Math.ceil(top) + step),
      );
      const name = target.getAttribute('aria-label') ?? target.textContent;
      return isLargeEnough ? [] : [`${name} (상자 ${Math.round(width)}×${Math.round(height)})`];
    });
    scrollTo(0, 0);
    return small;
  });

interface Bars {
  /** 가려진 것과 그때의 스크롤 위치 */
  covered: string[];
  /** 한 번이라도 붙어 있던 띠 */
  stuck: string[];
  /** 띠와 내비게이션 사이에 남은 높이의 최솟값. 화면 높이에 대한 비율 */
  room: number;
}

/** 맨 위부터 맨 아래까지 스크롤하며, 붙어 있는 띠와 내비게이션이 서로 가리는지와 글이 보일 자리를 본다. */
const inspectBars = (page: Page) =>
  page.evaluate((): Bars => {
    const nav = document.querySelector('nav')!;
    const isNavFixed = getComputedStyle(nav).position === 'fixed';
    const ground = isNavFixed ? nav : nav.closest('header')!;
    const bars = [...document.querySelectorAll('main *')].filter(
      (element) => getComputedStyle(element).position === 'sticky',
    );
    const nameOf = (element: Element) => element.getAttribute('aria-label') ?? element.textContent;
    const isCovered = (element: Element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return [0.02, 0.25, 0.5, 0.75, 0.98].some((x) =>
        [0.1, 0.5, 0.9].some(
          (y) =>
            !element.contains(document.elementFromPoint(left + width * x, top + height * y)),
        ),
      );
    };

    const covered = new Set<string>();
    const stuck = new Set<string>();
    let room = innerHeight;
    const end = document.documentElement.scrollHeight - innerHeight;
    for (let y = 0; y < end + 30; y += 30) {
      scrollTo(0, y);
      if (isCovered(ground)) covered.add(`스크롤 ${scrollY}px에서 가려진 내비게이션`);
      const edge = ground.getBoundingClientRect();
      let roomTop = isNavFixed ? 0 : edge.bottom;
      let roomBottom = isNavFixed ? edge.top : innerHeight;
      for (const bar of bars) {
        const { top, bottom } = getComputedStyle(bar);
        const box = bar.getBoundingClientRect();
        const isAtTop = Math.abs(box.top - parseFloat(top)) < 1;
        const isAtBottom = Math.abs(innerHeight - box.bottom - parseFloat(bottom)) < 1;
        if (!isAtTop && !isAtBottom) continue;
        stuck.add(nameOf(bar)!);
        if (isCovered(bar)) covered.add(`스크롤 ${scrollY}px에서 가려진 ${nameOf(bar)}`);
        if (isAtTop) roomTop = Math.max(roomTop, box.bottom);
        else roomBottom = Math.min(roomBottom, box.top);
      }
      room = Math.min(room, roomBottom - roomTop);
    }
    scrollTo(0, 0);
    return { covered: [...covered], stuck: [...stuck], room: room / innerHeight };
  });

/** 배치를 보는 화면. fontSize는 기기에서 정한 글자 크기이고 보통은 16이다. */
const LAYOUTS = [
  { width: 320, height: 740, fontSize: 16 },
  { width: 768, height: 740, fontSize: 16 },
  // 1024px부터 배치와 내비게이션의 색이 다르다.
  { width: 1280, height: 740, fontSize: 16 },
  // 가로로 돌린 휴대전화
  { width: 740, height: 360, fontSize: 16 },
  // 글자를 두 배로 키운 휴대전화
  { width: 360, height: 740, fontSize: 32 },
  { width: 360, height: 740, fontSize: 16 },
];

test('모든 화면에 axe 위반, 옆으로 넘친 것, 44px보다 작은 버튼, 서로 가리는 띠가 없다', async ({
  page,
  allowError,
}) => {
  // 화면을 한 번씩만 열어 모두 본다. 바쁜 PC에서는 기본 제한 60초를 넘는다.
  test.setTimeout(300_000);
  allowError(new RegExp(CRASH));
  const violations: string[] = [];
  const overflows: string[] = [];
  const smallTargets: string[] = [];
  const barProblems: string[] = [];
  const stuckBars = new Set<string>();

  const session = await page.context().newCDPSession(page);
  await session.send('Page.enable');
  for await (const screen of openScreens(page)) {
    // 물음이 떠 있으면 뒤 화면은 눌리지 않고, 멈춘 화면에는 내비게이션이 없다.
    const hasNav =
      (await page.getByRole('dialog').isHidden()) && (await page.locator('nav').count()) > 0;
    for (const { width, height, fontSize } of LAYOUTS) {
      await page.setViewportSize({ width, height });
      await session.send('Page.setFontSizes', {
        fontSizes: { standard: fontSize, fixed: fontSize },
      });
      const where = `${screen}, ${width}×${height}, 글자 ${fontSize}px`;
      const add = (problems: string[], found: string[]) =>
        problems.push(...found.map((each) => `${where}: ${each}`));

      add(overflows, await findOverflow(page));
      if (hasNav) {
        const { covered, stuck, room } = await inspectBars(page);
        add(barProblems, covered);
        if (room < 0.5) add(barProblems, [`남은 높이 ${room}`]);
        stuck.forEach((bar) => stuckBars.add(bar));
      }
      if (height < 740 || fontSize > 16) continue;

      add(smallTargets, await findSmallTargets(page));
      if (width !== 360 && width !== 1280) continue;

      const result = await new AxeBuilder({ page })
        // iframe이 없으므로 한 번에 돌린다. 시간이 절반으로 준다.
        .setLegacyMode()
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      add(
        violations,
        result.violations.map(({ id, nodes }) => `${id} ${nodes.map(({ target }) => target)}`),
      );
    }
  }

  expect.soft(violations, 'axe 위반').toEqual([]);
  expect.soft(overflows, '옆으로 넘친 것').toEqual([]);
  expect.soft(smallTargets, '44px보다 작은 것').toEqual([]);
  expect.soft(barProblems, '가려진 띠와 내비게이션, 좁아진 자리').toEqual([]);
  // 붙은 적이 없으면 아무것도 확인하지 못한 것이다.
  expect.soft([...stuckBars].sort(), '붙어 있던 띠').toEqual([
    '구역 바로 가기',
    '날짜가 바뀌었어요.새 카드 뽑기',
    '주제',
    '카드 방향',
    '카드 뽑기',
    '카드를 놓을 자리',
    '한 장 더 고르면 볼 수 있어요.이 세 장으로 보기',
  ]);
});

test('저장 안내와 업데이트 안내가 함께 있어도 320×568에서 스크롤 없이 뽑고, 세 장도 고를 수 있다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await blockStorage(page);
  await fakeUpdate(page);
  await page.goto('./');
  await expect(page.getByRole('alert')).toContainText('창을 닫으면 기록이 사라져요');
  await expect(button(page, '업데이트')).toBeInViewport({ ratio: 1 });
  const label = (await page.getByText('카드 뽑기', { exact: true }).boundingBox())!;
  const nav = (await page.getByRole('navigation').boundingBox())!;
  expect(label.y + label.height).toBeLessThanOrEqual(nav.y);

  await button(page, '카드 뽑기').click();
  await expect(heading(page, '금전')).toBeVisible();
  await page.getByRole('link', { name: '세 장' }).click();
  await openDeck(page);
  for (const place of [1, 28, 55]) await deckCard(page, place).click();
  await button(page, '이 세 장으로 보기').click();
  await expect(page.getByRole('article')).toHaveCount(3);
  await expect(button(page, '업데이트')).toBeVisible();
});

test('동작 줄이기 설정에서는 한 장과 세 장 모두 뒤집지 않고 앞면을 바로 보여 준다', async ({ page }) => {
  // 이 설정이 없을 때 뒤집는 것은 daily.spec.ts와 spread.spec.ts가 본다.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const countAnimations = () => page.evaluate(() => document.getAnimations().length);
  await page.goto('./');
  await button(page, '카드 뽑기').click();
  await expect(page.getByRole('article').getByRole('img')).toBeVisible();
  expect(await countAnimations()).toBe(0);
  await expect(heading(page, '전반')).toBeVisible();
  expect(await countAnimations()).toBe(0);

  await page.goto('./#/spread');
  await openDeck(page);
  for (const place of [1, 28, 55]) await deckCard(page, place).click();
  await button(page, '이 세 장으로 보기').click();
  await expect(page.getByRole('article').getByRole('img')).toHaveCount(3);
  expect(await countAnimations()).toBe(0);
  await expect(heading(page, '전반')).toHaveCount(3);
  expect(await countAnimations()).toBe(0);
});
