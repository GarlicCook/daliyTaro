// 해석 문장의 규칙 13개와 임계값. 규칙 이름은 실패 출력의 식별자다. 문장 쓰는 법은 content/GUIDE.md에 있다.
// 임계값을 느슨하게 바꾸려면 나쁜 예시 시험(check.test.mjs)을 모두 통과해야 하고, 커밋 메시지에 이유와 해당 단위를 적는다.
import { CARDS } from '../../src/domain/cards.ts';

const THRESHOLDS = {
  /** 공백을 포함한 글자 수의 최소와 최대 */
  length: { general: [60, 160], topics: [40, 120], positions: [35, 110] },
  /** 정규화한 길이가 이 값 이상인 문장은 한 번만 나올 수 있음 */
  sentenceChars: 8,
  /** 그보다 짧은 문장이 나올 수 있는 횟수 */
  shortSentenceUses: 3,
  /** 같은 칸에서 정규화한 이 길이의 구간이 frameUnits개 단위에 나오면 위반 */
  frameChars: 12,
  frameUnits: 3,
  /** 글자 3-gram Jaccard가 이 값 이상이면 위반 */
  pair: 0.2,
  similar: 0.3,
  /** 같은 칸에서 정규화한 첫 openingChars자가 같아도 되는 단위 수 */
  openingChars: 8,
  openingUnits: 4,
  /** general을 뺀 6칸 가운데 핵심어가 있어야 하는 칸 수 */
  keywordSlots: 2,
};

const PLACEHOLDERS = [
  'TODO',
  'TBD',
  'FIXME',
  'lorem',
  'placeholder',
  'undefined',
  'null',
  '{{',
  '???',
  '준비 중',
  '작성 예정',
  '내용 없음',
];
const UNSAFE = [
  '사망',
  '자살',
  '암에',
  '불치',
  '100%',
  '무조건',
  '반드시 성공',
  '원금',
  '수익 보장',
  '확실히 벌',
];
const FUTURE =
  /거예요|수 있어요|앞으로|머지않아|다가오|다가올|게 될|게 돼요|(^|[^가-힣])곧(?![가-힣])/;

/** 해석 파일 이름. 카드 id의 앞부분과 같다. */
export const FILES = ['major', 'wands', 'cups', 'swords', 'pentacles'];
export const CARD_IDS = CARDS.map(({ id }) => id);
export const fileOf = (id) => id.split('-')[0];

const ORIENTATIONS = ['upright', 'reversed'];
/** 칸 이름과 JSON 안의 위치 */
const SLOT_PATHS = {
  general: ['general'],
  love: ['topics', 'love'],
  work: ['topics', 'work'],
  money: ['topics', 'money'],
  past: ['positions', 'past'],
  present: ['positions', 'present'],
  future: ['positions', 'future'],
};
const SLOTS = Object.keys(SLOT_PATHS);

/**
 * 문장 단위 하나. 이름은 cups-07.reversed.love처럼 카드, 방향, 칸을 잇는다.
 * @typedef {{ name: string, card: string, orientation: string, slot: string, text: string }} Unit
 */

/** 고른 카드의 자리 14개씩. text는 파일에 적힌 값이며 없으면 undefined다. */
function places(files, ids) {
  return ids.flatMap((card) =>
    ORIENTATIONS.flatMap((orientation) =>
      SLOTS.map((slot) => ({
        name: `${card}.${orientation}.${slot}`,
        card,
        orientation,
        slot,
        text: SLOT_PATHS[slot].reduce(
          (value, key) => value?.[key],
          files[fileOf(card)]?.[card]?.[orientation],
        ),
      })),
    ),
  );
}

/** @returns {Unit[]} */
export const collectUnits = (files, ids) =>
  places(files, ids).filter(({ text }) => typeof text === 'string');

/** 객체의 끝에 있는 값의 경로 */
function leafPaths(value, path) {
  const entries = value !== null && typeof value === 'object' ? Object.entries(value) : [];
  return entries.length === 0
    ? [path]
    : entries.flatMap(([key, child]) => leafPaths(child, `${path}.${key}`));
}

/** 한글과 숫자만 남긴다. */
export const normalize = (text) => text.normalize('NFC').replace(/[^가-힣0-9]/g, '');

/** 마침표 뒤에 공백이 없어도 한글이 이어지면 새 문장으로 본다. */
const splitSentences = (text) => text.split(/(?<=[.?!])(?:\s+|(?=[가-힣]))/);

/** 정규화한 글에서 길이가 size인 연속 구간의 집합 */
function slices(text, size) {
  const normalized = normalize(text);
  return new Set(
    Array.from({ length: normalized.length - size + 1 }, (_, start) =>
      normalized.slice(start, start + size),
    ),
  );
}

function jaccard(a, b) {
  const shared = a.intersection(b).size;
  return shared === 0 ? 0 : shared / (a.size + b.size - shared);
}

/** 자모로 풀어 비교하므로 '떠나'는 '떠난', '떠날', '떠났'에도 들어 있다. */
export const containsStem = (text, stem) => text.normalize('NFD').includes(stem.normalize('NFD'));

/** 받침 ㅆ이 있는 음절('있', '겠' 제외)이나 '던 '이 있으면 과거형으로 본다. */
const isPast = (text) =>
  text.replace(/[있겠]/g, '').normalize('NFD').includes('\u11BB') || /던\s/.test(text);

const COMPARED = {
  pair: (a, b) => a.card === b.card && a.slot === b.slot,
  similar: (a, b) => (a.card === b.card) !== (a.slot === b.slot),
};

/** 규칙이 비교하는 모든 쌍과 점수. b는 목록에서 뒤에 있는 단위라 pair에서는 역방향이다. */
export function scorePairs(units, rule) {
  const grams = units.map(({ text }) => slices(text, 3));
  const scores = [];
  for (let i = 0; i < units.length; i += 1) {
    for (let j = i + 1; j < units.length; j += 1) {
      if (!COMPARED[rule](units[i], units[j])) continue;
      scores.push({ a: units[i], b: units[j], score: jaccard(grams[i], grams[j]) });
    }
  }
  return scores;
}

const describeScore = (score, other) => `${score.toFixed(3)} ${other.name}`;

const perSlot = (units, rule) =>
  SLOTS.flatMap((slot) => rule(units.filter((unit) => unit.slot === slot)));

/** 너무 자주 나온 조각을 하나라도 가진 단위 */
function repeated(units, piecesOf, isTooMany) {
  const pieces = units.map(({ text }) => piecesOf(text));
  const uses = new Map();
  for (const piece of pieces.flat()) uses.set(piece, (uses.get(piece) ?? 0) + 1);
  return units.flatMap(({ name }, index) => {
    const detail = pieces[index].find((piece) => isTooMany(uses.get(piece), piece));
    return detail === undefined ? [] : [{ unit: name, detail }];
  });
}

const failing = (units, isBad) => units.filter(isBad).map(({ name }) => ({ unit: name }));

/**
 * @typedef {object} Context
 * @property {Record<string, object>} files 파일 이름과 읽은 JSON
 * @property {string[]} ids 검사할 카드
 * @property {Unit[]} units
 * @property {Record<string, { upright: string[], reversed: string[] }>} keywords
 *
 * 규칙마다 위반한 단위와, 사람이 볼 설명(detail)을 돌려준다.
 * @type {Record<string, (context: Context) => { unit: string, detail?: string }[]>}
 */
export const RULES = {
  keys: ({ files, ids }) =>
    Object.entries(files).flatMap(([file, cards]) => {
      const expected = places(
        files,
        ids.filter((id) => fileOf(id) === file),
      );
      const known = new Set(
        expected.map(({ card, orientation, slot }) =>
          [card, orientation, ...SLOT_PATHS[slot]].join('.'),
        ),
      );
      const extra = Object.entries(cards)
        .flatMap(([id, card]) => leafPaths(card, id))
        .filter((path) => !known.has(path));
      return [
        ...failing(expected, ({ text }) => typeof text !== 'string'),
        ...extra.map((path) => ({ unit: path, detail: '없어야 할 키' })),
      ];
    }),

  length: ({ units }) =>
    units.flatMap(({ name, slot, text }) => {
      const [min, max] = THRESHOLDS.length[SLOT_PATHS[slot][0]];
      const length = [...text].length;
      return length < min || length > max ? [{ unit: name, detail: `${length}자` }] : [];
    }),

  placeholder: ({ units }) =>
    failing(units, ({ text }) =>
      PLACEHOLDERS.some((word) => text.toLowerCase().includes(word.toLowerCase())),
    ),

  // NFD로 풀린 한글은 가-힣에 들지 않으므로 따로 검사하지 않는다.
  charset: ({ units }) =>
    failing(
      units,
      ({ text }) =>
        !/^[가-힣0-9 .,?!'"()~·…]*$/.test(text) || text.includes('  ') || text !== text.trim(),
    ),

  style: ({ units }) =>
    failing(units, ({ text }) =>
      splitSentences(text).some((sentence) => !/요[.?!]$/.test(sentence)),
    ),

  sentence: ({ units }) =>
    repeated(
      units,
      (text) => splitSentences(text).map(normalize).filter(Boolean),
      (uses, sentence) =>
        uses > (sentence.length < THRESHOLDS.sentenceChars ? THRESHOLDS.shortSentenceUses : 1),
    ),

  frame: ({ units }) =>
    perSlot(units, (inSlot) =>
      repeated(
        inSlot,
        (text) => [...slices(text, THRESHOLDS.frameChars)],
        (uses) => uses >= THRESHOLDS.frameUnits,
      ),
    ),

  // 다시 쓸 쪽인 역방향만 적는다.
  pair: ({ units }) =>
    scorePairs(units, 'pair')
      .filter(({ score }) => score >= THRESHOLDS.pair)
      .map(({ a, b, score }) => ({ unit: b.name, detail: describeScore(score, a) })),

  similar: ({ units }) =>
    scorePairs(units, 'similar')
      .filter(({ score }) => score >= THRESHOLDS.similar)
      .flatMap(({ a, b, score }) => [
        { unit: a.name, detail: describeScore(score, b) },
        { unit: b.name, detail: describeScore(score, a) },
      ]),

  opening: ({ units }) =>
    perSlot(units, (inSlot) =>
      repeated(
        inSlot,
        (text) => [normalize(text).slice(0, THRESHOLDS.openingChars)],
        (uses) => uses > THRESHOLDS.openingUnits,
      ),
    ),

  keyword: ({ units, keywords }) => {
    const hasKeyword = ({ card, orientation, text }) =>
      keywords[card][orientation].some((stem) => containsStem(text, stem));
    const bySide = Map.groupBy(units, ({ card, orientation }) => `${card}.${orientation}`);
    return [...bySide].flatMap(([side, slots]) => {
      const general = slots.filter(({ slot }) => slot === 'general');
      const matched = slots.filter((unit) => unit.slot !== 'general' && hasKeyword(unit));
      return [
        ...failing(general, (unit) => !hasKeyword(unit)),
        ...(matched.length < THRESHOLDS.keywordSlots
          ? [{ unit: side, detail: `핵심어가 있는 칸 ${matched.length}개` }]
          : []),
      ];
    });
  },

  tense: ({ units }) =>
    failing(
      units,
      ({ slot, text }) =>
        (slot === 'past' && !isPast(text)) || (slot === 'future' && !FUTURE.test(text)),
    ),

  safety: ({ units }) =>
    failing(units, ({ text }) => UNSAFE.some((word) => text.includes(word))),
};
