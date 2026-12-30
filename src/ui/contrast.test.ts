import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';

const css = readFileSync(path.join(import.meta.dirname, 'tokens.css'), 'utf8');

/** WCAG 2의 상대 휘도 */
function luminance(token: string) {
  const hex = new RegExp(`--${token}: #([0-9a-f]{6});`, 'i').exec(css)?.[1];
  if (!hex) throw new Error(`tokens.css에 --${token} 색이 없습니다.`);
  const [red, green, blue] = [0, 2, 4].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(a: string, b: string) {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

test('계산이 맞다: 계획의 표에 적힌 값과 같다', () => {
  expect(contrast('ink', 'sky')).toBeCloseTo(9.11, 1);
  expect(contrast('ink', 'field')).toBeCloseTo(2.89, 1);
});

// 새 조합으로 글자를 쓰려면 여기에 먼저 더한다. 먹색과 노란색은 땅 위에, 벽돌색은 하늘 위에 글자로 쓰지 않는다.
test.each([
  ['ink', 'sky'],
  ['ink', 'stock'],
  ['ink', 'yolk'],
  ['stock', 'field'],
  ['brick', 'stock'],
  ['stock', 'brick'],
  ['stock', 'plum'],
])('%s 글자는 %s 바탕에서 4.5:1 이상이다', (text, background) => {
  expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
});

test.each([
  ['카드지와 버튼의 먹선, 하늘 위', 'ink', 'sky'],
  ['버튼의 먹선, 카드지 위', 'ink', 'stock'],
  ['주 버튼의 먹선', 'ink', 'yolk'],
  ['현재 메뉴, 땅 위', 'yolk', 'field'],
  ['땅과 하늘의 경계', 'field', 'sky'],
  ['오류 안내의 테두리, 하늘 위', 'brick', 'sky'],
  ['오류 안내의 테두리, 카드지 위', 'brick', 'stock'],
  ['카드 뒷면의 선', 'stock', 'plum'],
])('%s(%s, %s)는 3:1 이상이다', (_name, line, background) => {
  expect(contrast(line, background)).toBeGreaterThanOrEqual(3);
});

test.each(['sky', 'stock', 'yolk', 'field', 'brick', 'plum'])(
  '초점 표시의 두 선 가운데 하나는 %s 바탕에서 3:1 이상이다',
  (background) => {
    const best = Math.max(contrast('ink', background), contrast('stock', background));
    expect(best).toBeGreaterThanOrEqual(3);
  },
);
