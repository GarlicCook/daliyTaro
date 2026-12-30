// 해석 문장을 규칙 13개로 검사한다. 규칙과 임계값은 rules.mjs에 있다.
// 사용법: node scripts/content/check.mjs [--file major,wands] [--cards major-00,cups-08]
//         [--max-gzip 36000] [--detail]
//   인자가 없으면 78장을 모두 검사한다. 단위끼리의 비교는 고른 대상 안에서만 한다.
//   stdout: 위반마다 `<단위> <규칙>` 한 줄(예: cups-07.reversed.love pair). 이름순이고 실행할 때마다 같다.
//   stderr: --detail을 주면 위반마다 잰 값과 상대, pair와 similar의 최대값, gzip 합계,
//           되풀이되는 맺음과 틀과 소품의 칸별 수, 상한을 넘은 방향, 파일별 상한을 쓴다. 이것은 위반이 아니다.
//   종료 코드: 위반이 없으면 0, 위반이 있거나 검사할 대상이 없으면 1.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { CARD_IDS, collectUnits, fileOf, FILES, RULES, scorePairs } from './rules.mjs';

export const CONTENT_DIR = path.resolve(import.meta.dirname, '../../content/ko');

const sentences = (text) => text.split(/(?<=[.?!])\s+/);
const endsWithSeyo = ({ text }) => /세요[.?!]$/.test(text);
const endsWithCondition = ({ text }) =>
  /(?<!아니|[장화반측표정전국체])면(?=[\s,])/.test(sentences(text).at(-1));
/** '알게 돼요'처럼 허락이 아닌 '돼요'는 뺀다. */
const endsWithPermission = ({ text }) =>
  /(괜찮아요|[도면] (좋아요|돼요)|늦지 않아요|만해요)[.?!]$/.test(text);
const asks = ({ text }) => text.includes('?');
/** 두 화면에서 바로 다음에 읽는 칸 */
const NEXT_SLOTS = {
  past: ['general'],
  present: ['general'],
  future: ['general'],
  general: ['love', 'work', 'money'],
  love: ['work'],
  work: ['money'],
};
/** '아니라서'는 까닭을 대는 말이라 뺀다. */
const CONTRAST = /말고|기보다|대신|(까요|나요|가요),|[와과] .*달라요|아니라[ ,]/;
/** '아팠어도'처럼 받침 ㅆ 뒤에 '어도'가 오는 꼴. '있어도'는 뺀다. */
const hasPastThough = (text) =>
  text.replaceAll('있', '').normalize('NFD').includes(`\u11BB${'어도'.normalize('NFD')}`);

/**
 * GUIDE.md의 "피할 틀" 가운데 낱말로 셀 수 있는 것. 어림값이라 규칙으로 쓰지 않는다.
 * max는 한 방향 7칸에서 허용하는 칸 수다.
 */
const HABITS = [
  { name: '-세요 맺음', has: endsWithSeyo },
  { name: '-(으)면 맺음', has: endsWithCondition },
  { name: '허락 맺음', has: endsWithPermission },
  { name: '물음', max: 2, has: asks },
  { name: '맞세우기', max: 1, has: ({ text }) => CONTRAST.test(text) },
  {
    name: '첫 문장 수 있어요',
    max: 2,
    has: ({ text }) => /수(도)? 있(어요|을)/.test(sentences(text)[0]),
  },
  {
    name: '카드예요로 열기',
    max: 0,
    has: ({ slot, text }) => slot === 'general' && /카드예요[.?!]$/.test(sentences(text)[0]),
  },
  {
    name: '딱 하나만',
    max: 1,
    has: ({ text }) => /하나만|하나부터|(?<![가-힣])한 (가지|문장|장|명|끼)/.test(text),
  },
  {
    name: '소품 적기',
    max: 1,
    has: ({ text }) => /목록|달력|문서|종이|메모|날짜|적어|적은/.test(text),
  },
  {
    name: '소품 믿을 사람',
    max: 1,
    has: ({ text }) => /믿을 만한|(?<![가-힣])한 (명|사람에게)/.test(text),
  },
  { name: '소품 먹는 것', max: 1, has: ({ text }) => /밥|국물|식탁|식사|점심|한 끼/.test(text) },
  {
    name: '소품 담는 것',
    max: 1,
    has: ({ text }) => /서랍|상자|가방|배낭|보따리|지갑|봉투/.test(text),
  },
];
/** 한 방향의 상한 */
const SIDE_CAPS = [
  {
    name: '권하는 맺음',
    max: 4,
    has: (unit) => endsWithSeyo(unit) || endsWithCondition(unit) || endsWithPermission(unit),
  },
  {
    name: 'love work money 모두 -세요',
    max: 2,
    has: (unit) => ['love', 'work', 'money'].includes(unit.slot) && endsWithSeyo(unit),
  },
  {
    name: '이어 읽는 물음',
    max: 0,
    has: (unit, _index, side) =>
      asks(unit) && side.some((next) => NEXT_SLOTS[unit.slot]?.includes(next.slot) && asks(next)),
  },
  ...HABITS.filter(({ max }) => max !== undefined),
];
/** 한 파일의 상한. share는 그 칸의 단위 가운데 차지해도 되는 몫이며, 적어도 한 칸은 허용한다. */
const FILE_CAPS = [
  {
    name: '뒤집힌 그림',
    slot: 'general',
    max: 3,
    has: ({ orientation, text }) => orientation === 'reversed' && /거꾸로|뒤집/.test(text),
  },
  {
    name: 'past 고생+얻은 것',
    slot: 'past',
    share: 1 / 2,
    has: ({ text }) => /지만|그래도|덕분/.test(text) || hasPastThough(text),
  },
  { name: 'past 물음', slot: 'past', share: 1 / 3, has: asks },
  {
    name: 'future 해 두세요',
    slot: 'future',
    share: 1 / 3,
    has: ({ text }) => /두세요[.?!]$/.test(text),
  },
];

/** 습관의 칸별 수, 상한을 넘은 방향, 파일별 상한을 한 줄씩 돌려준다. */
function describeHabits(units) {
  const bySlot = [...Map.groupBy(units, ({ slot }) => slot)];
  const bySide = Map.groupBy(units, ({ card, orientation }) => `${card}.${orientation}`);
  const byFile = Map.groupBy(units, ({ card }) => fileOf(card));
  return [
    ...HABITS.map(({ name, has }) => {
      const perSlot = bySlot.map(([slot, list]) => `${slot} ${list.filter(has).length}`);
      return `${name} ${units.filter(has).length}/${units.length}: ${perSlot.join(', ')}`;
    }),
    ...[...bySide].flatMap(([side, list]) => {
      const over = SIDE_CAPS.flatMap(({ name, max, has }) => {
        const uses = list.filter(has).length;
        return uses > max ? [`${name} ${uses}/${max}`] : [];
      });
      return over.length === 0 ? [] : [`${side} 상한 넘음: ${over.join(', ')}`];
    }),
    ...[...byFile].map(([file, list]) => {
      const caps = FILE_CAPS.map(({ name, slot, max, share, has }) => {
        const inSlot = list.filter((unit) => unit.slot === slot);
        const limit = max ?? Math.max(1, Math.floor(inSlot.length * share));
        const uses = inSlot.filter(has).length;
        return `${name} ${uses}/${limit}${uses > limit ? ' 넘음' : ''}`;
      });
      return `${file}.json 파일 상한: ${caps.join(', ')}`;
    }),
  ];
}

const splitList = (value) => value?.split(',').filter(Boolean);

/** 고른 카드와, 없는 파일이나 고른 파일 밖의 카드 이름 */
function selectCards({ file, cards }) {
  const files = splitList(file) ?? FILES;
  const inFiles = CARD_IDS.filter((id) => files.includes(fileOf(id)));
  const wanted = splitList(cards) ?? inFiles;
  return {
    ids: inFiles.filter((id) => wanted.includes(id)),
    unknown: [
      ...files.filter((name) => !FILES.includes(name)),
      ...wanted.filter((id) => !inFiles.includes(id)),
    ],
  };
}

/** 종료 코드를 돌려준다. */
export function run(args, { dir = CONTENT_DIR, write = console.log, warn = console.error } = {}) {
  const { values } = parseArgs({
    args,
    options: {
      file: { type: 'string' },
      cards: { type: 'string' },
      'max-gzip': { type: 'string' },
      detail: { type: 'boolean', default: false },
    },
  });
  const { ids, unknown } = selectCards(values);
  if (ids.length === 0 || unknown.length > 0) {
    warn(`검사할 대상이 없어요: ${unknown.join(', ')}`);
    return 1;
  }

  const files = {};
  const violations = [];
  let gzipBytes = 0;
  for (const name of new Set(ids.map(fileOf))) {
    try {
      const source = readFileSync(path.join(dir, `${name}.json`));
      gzipBytes += gzipSync(source).length;
      const cards = Object.entries(JSON.parse(source));
      files[name] = Object.fromEntries(
        values.cards ? cards.filter(([id]) => ids.includes(id)) : cards,
      );
    } catch (error) {
      violations.push({ unit: `${name}.json`, rule: 'keys', detail: error.message });
    }
  }

  const units = collectUnits(files, ids);
  const keywords = JSON.parse(readFileSync(path.join(dir, 'keywords.json'), 'utf8'));
  for (const [rule, check] of Object.entries(RULES)) {
    const found = check({ files, ids, units, keywords });
    violations.push(...found.map((violation) => ({ ...violation, rule })));
  }
  // 숫자가 아닌 상한도 위반이 되도록 뒤집어 비교한다.
  if (values['max-gzip'] !== undefined && !(gzipBytes <= Number(values['max-gzip']))) {
    violations.push({ unit: '(total)', rule: 'gzip', detail: `상한 ${values['max-gzip']}` });
  }

  const lines = violations.map(({ unit, rule }) => `${unit} ${rule}`);
  for (const line of [...new Set(lines)].sort()) write(line);

  if (values.detail) {
    for (const { unit, rule, detail = '' } of violations) warn(`${unit} ${rule} ${detail}`);
    for (const rule of ['pair', 'similar']) {
      const [top] = scorePairs(units, rule).sort((x, y) => y.score - x.score);
      if (top) warn(`${rule} 최대 ${top.score.toFixed(3)} ${top.a.name} ${top.b.name}`);
    }
    warn(`gzip 합계 ${gzipBytes}`);
    describeHabits(units).forEach((line) => warn(line));
  }
  return violations.length === 0 ? 0 : 1;
}

if (import.meta.main) process.exitCode = run(process.argv.slice(2));
