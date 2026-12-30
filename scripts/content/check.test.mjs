import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { CONTENT_DIR, run as runCheck } from './check.mjs';
import { run as runPreview } from './preview.mjs';
import { CARD_IDS, collectUnits, containsStem, fileOf, RULES } from './rules.mjs';

const readJson = (...parts) => JSON.parse(readFileSync(path.join(...parts), 'utf8'));
const fixture = (name) => readJson(import.meta.dirname, 'fixtures', name);
const bad = fixture('bad-samples.json');
const keywords = readJson(CONTENT_DIR, 'keywords.json');

/** 정상 문장 28개(major-00, cups-08). 고쳐도 되는 새 객체를 돌려준다. */
const goodCards = () => fixture('good-samples.json');
const GOOD_IDS = Object.keys(goodCards());

function context(cards) {
  const files = {};
  for (const [id, card] of Object.entries(cards)) (files[fileOf(id)] ??= {})[id] = card;
  return { files, ids: GOOD_IDS, units: collectUnits(files, GOOD_IDS), keywords };
}

function unit(name, text) {
  const [card, orientation, slot] = name.split('.');
  return { name, card, orientation, slot, text };
}
/** 서로 다른 카드의 같은 칸에 놓은 문장들 */
const inSlot = (slot, texts) =>
  texts.map((text, index) => unit(`${CARD_IDS[index]}.upright.${slot}`, text));
/** 한 카드의 같은 칸에 놓은 정방향과 역방향 */
const bothSides = ([upright, reversed]) => [
  unit('major-00.upright.love', upright),
  unit('major-00.reversed.love', reversed),
];
const names = (units) => units.map(({ name }) => name);
const flagged = (rule, ctx) => [
  ...new Set(RULES[rule]({ keywords, ...ctx }).map((violation) => violation.unit)),
];

const brokenKeys = () => {
  const cards = goodCards();
  delete cards['major-00'].reversed.topics.love;
  cards['cups-08'].upright.general = null;
  cards['cups-08'].upright.topics.luck = '남는 칸이에요.';
  cards['major-22'] = { upright: '없는 카드예요.' };
  return context(cards);
};
const opening = (count) =>
  inSlot(
    'love',
    ['바람', '파도', '햇볕', '들꽃', '눈길'].slice(0, count).map((word) => `같은 말로 시작하는 ${word}`),
  );
const forecast = '오래 걸어온 길 끝에 작은 문이 보여요.';

/** 규칙마다 위반 예시와 걸려야 할 단위, 통과 예시. unit 목록이면 모두 걸려야 한다. */
const CASES = {
  keys: {
    violating: brokenKeys(),
    expected: [
      'major-00.reversed.love',
      'major-22.upright',
      'cups-08.upright.general',
      'cups-08.upright.topics.luck',
    ],
    passing: context(goodCards()),
  },
  length: {
    violating: [
      ...inSlot('general', ['가'.repeat(59), '가'.repeat(161)]),
      ...inSlot('money', ['가'.repeat(39), '가'.repeat(121)]),
      ...inSlot('past', ['가'.repeat(34), '가'.repeat(111)]),
    ],
    passing: [
      ...inSlot('general', ['가'.repeat(60), '가 '.repeat(80)]),
      ...inSlot('money', ['가'.repeat(40), '가'.repeat(120)]),
      ...inSlot('past', ['가'.repeat(35), '가'.repeat(110)]),
    ],
  },
  placeholder: {
    violating: inSlot('love', [
      'TODO',
      'tbd',
      'FIXME 고치기',
      'Lorem ipsum',
      'placeholder',
      'undefined',
      'null',
      '{{love}}',
      '정말요???',
      '준비 중이에요.',
      '작성 예정이에요.',
      '내용 없음',
    ]),
    passing: inSlot('love', ['준비를 마친 중요한 날이에요. 정말요?']),
  },
  charset: {
    violating: inSlot('love', [
      'love를 찾아요.',
      '愛를 찾아요.',
      '웃어요ㅎㅎ.',
      '두 칸  띄워요.',
      ' 앞을 띄워요.',
      '뒤를 띄워요. ',
      '줄을\n바꿔요.',
      '줄표를 써요 — 그래요.',
      '풀어 쓴 한글이에요.'.normalize('NFD'),
    ]),
    passing: inSlot('love', ['"괜찮아요." 하고 (속으로) 말해요, 3번·4번… \'그래요\'~ 정말요?!']),
  },
  style: {
    violating: inSlot('love', [
      '마음이 열린다.',
      '문이 열려요. 그리고 닫힌다.',
      '붙여 쓴다.그래도 걸려요.',
      '마침표가 없어요',
      '말끝을 흐려요…',
    ]),
    passing: inSlot('love', ['"괜찮다."라고 말해 봐요. 글쎄… 정말요? 3.5배나 커요!']),
  },
  sentence: {
    violating: [
      unit('major-00.upright.love', '첫 문장은 달라요. 창문을 열고 숨을 쉬어요.'),
      unit('cups-08.reversed.work', '창문을 열고, 숨을 쉬어요! 뒤 문장은 또 달라요.'),
      ...inSlot('past', ['그래요. 하나예요.', '그래요. 둘이에요.', '그래요. 셋이에요. 그래요.']),
    ],
    passing: inSlot('past', ['그래요. 하나예요.', '그래요. 둘이에요.', '그래요. 셋이에요.']),
  },
  frame: {
    violating: inSlot('love', [
      `아침에는 ${forecast}`,
      `저녁에는 ${forecast}`,
      `밤이 되면 ${forecast}`,
    ]),
    passing: [
      ...inSlot('love', [`아침에는 ${forecast}`, `저녁에는 ${forecast}`]),
      ...inSlot('work', [`밤이 되면 ${forecast}`]),
    ],
  },
  pair: {
    violating: bothSides(bad.negatedPairs.sets[0]),
    expected: ['major-00.reversed.love'],
    passing: context(goodCards()),
  },
  similar: {
    violating: [
      unit('major-00.upright.love', bad.negatedPairs.sets[0][0]),
      unit('major-00.reversed.work', bad.negatedPairs.sets[0][1]),
    ],
    // 같은 카드의 같은 칸은 pair가, 카드와 칸이 모두 다른 단위는 아무도 비교하지 않는다.
    passing: [
      ...bothSides(bad.negatedPairs.sets[0]),
      unit('cups-08.upright.money', bad.negatedPairs.sets[0][0]),
    ],
  },
  opening: { violating: opening(5), passing: opening(4) },
  keyword: {
    violating: [
      unit('major-00.upright.general', '저울이 한쪽으로 기울어요.'),
      unit('major-00.upright.love', '모험 같은 만남이에요.'),
      unit('major-00.upright.work', '저울질을 멈춰요.'),
    ],
    expected: ['major-00.upright.general', 'major-00.upright'],
    passing: [
      unit('major-00.upright.general', '첫발을 떼요.'),
      unit('major-00.upright.love', '모험 같은 만남이에요.'),
      unit('major-00.upright.future', '곧 떠날 채비를 해요.'),
    ],
  },
  tense: {
    violating: [
      unit('major-00.upright.past', '그때도 길 위에 있어요.'),
      unit('major-00.upright.future', '곧바로 길을 걸어요.'),
    ],
    passing: [
      ...inSlot('past', ['길을 걸었어요.', '걷던 길이 있어요.']),
      ...inSlot('future', [
        '새 길이 열릴 거예요.',
        '편히 쉴 수 있어요.',
        '앞으로 걸어요.',
        '머지않아 만나요.',
        '다가오는 봄을 기다려요.',
        '다가올 봄을 기다려요.',
        '웃게 될 일이 있어요.',
        '웃게 돼요.',
        '곧, 문이 열려요.',
      ]),
      unit('major-00.upright.love', '오늘을 살아요.'),
    ],
  },
  safety: {
    violating: inSlot('money', [
      '사망',
      '자살',
      '암에 걸려요.',
      '불치',
      '100% 맞아요.',
      '무조건 돼요.',
      '반드시 성공해요.',
      '원금을 지켜요.',
      '수익 보장이에요.',
      '확실히 벌어요.',
    ]),
    passing: inSlot('money', ['반드시 필요한 것만 사요. 성공을 서두르지 않아요.']),
  },
};

test('규칙은 계획의 13개다', () => {
  expect(Object.keys(RULES)).toEqual(Object.keys(CASES));
  expect(Object.keys(RULES)).toHaveLength(13);
});

describe.each(Object.entries(CASES))('%s', (rule, { violating, expected, passing }) => {
  const toContext = (sample) => (Array.isArray(sample) ? { units: sample } : sample);

  test('위반 예시가 걸린다', () => {
    const wanted = expected ?? names(violating);
    expect(flagged(rule, toContext(violating)).sort()).toEqual([...wanted].sort());
  });

  test('통과 예시는 걸리지 않는다', () => {
    expect(flagged(rule, toContext(passing))).toEqual([]);
  });
});

describe('나쁜 예시와 정상 문장', () => {
  test('나쁜 예시의 수는 부정문 5쌍, 문장틀 3개, 빈칸 채우기 3개, 마지막 문장이 같은 8개다', () => {
    const sizes = (group) => bad[group].sets.map((set) => set.length);
    expect(sizes('negatedPairs')).toEqual([2, 2, 2, 2, 2]);
    expect(sizes('swappedNouns')).toEqual([3]);
    expect(sizes('filledBlanks')).toEqual([3]);
    expect(sizes('sharedClosing')).toEqual([8, 8]);
  });

  test.each(bad.negatedPairs.sets)('부정문 쌍이 pair에 걸린다: %s', (...texts) => {
    expect(bad.negatedPairs.caughtBy).toEqual(['pair']);
    expect(flagged('pair', { units: bothSides(texts) })).toEqual(['major-00.reversed.love']);
  });

  const groups = ['swappedNouns', 'filledBlanks', 'sharedClosing'].flatMap((group) =>
    bad[group].caughtBy.flatMap((rule) =>
      bad[group].sets.map((texts, index) => [`${group} ${index + 1}`, rule, texts]),
    ),
  );
  test.each(groups)('%s: 모든 문장이 %s에 걸린다', (_group, rule, texts) => {
    const units = inSlot('love', texts);
    expect(flagged(rule, { units })).toEqual(expect.arrayContaining(names(units)));
  });

  test('정상 과거형 8개는 past로 인정된다', () => {
    const texts = [
      '관계가 멀어졌어요.',
      '선택이 어려웠어요.',
      '불안이 커졌어요.',
      '기회를 봤어요.',
      '배워 봤어요.',
      '용기를 줬어요.',
      '혼자 견디던 시기예요.',
      '믿음이 있었어요.',
    ];
    expect(flagged('tense', { units: inSlot('past', texts) })).toEqual([]);
  });

  test.each(['past', 'future'])('라운드 1이 잘못 인정하던 문장은 %s로 인정되지 않는다', (slot) => {
    const units = inSlot(slot, bad.wrongTense[slot]);
    expect(flagged('tense', { units })).toEqual(names(units));
  });

  test('정상 문장 28개는 13개 규칙에 하나도 걸리지 않는다', () => {
    const good = context(goodCards());
    expect(good.units).toHaveLength(28);
    for (const rule of Object.keys(RULES)) expect([rule, flagged(rule, good)]).toEqual([rule, []]);
  });
});

describe('keywords.json', () => {
  test('카드 78장의 두 방향에 서로 다른 어간이 5~8개씩 있다', () => {
    expect(Object.keys(keywords)).toEqual(CARD_IDS);
    const lists = Object.values(keywords).flatMap(({ upright, reversed }) => [upright, reversed]);
    expect(lists).toHaveLength(156);
    for (const stems of lists) {
      expect(new Set(stems).size).toBe(stems.length);
      expect(stems.length).toBeGreaterThanOrEqual(5);
      expect(stems.length).toBeLessThanOrEqual(8);
    }
  });

  test('같은 카드의 정방향과 역방향 어간은 겹치거나 서로를 포함하지 않는다', () => {
    const overlaps = Object.entries(keywords).flatMap(([id, { upright, reversed }]) =>
      upright.flatMap((a) =>
        reversed
          .filter((b) => containsStem(a, b) || containsStem(b, a))
          .map((b) => `${id} ${a} ${b}`),
      ),
    );
    expect(overlaps).toEqual([]);
  });

  test('두 카드의 문장을 통째로 바꾸면 네 방향이 모두 keyword에 걸린다', () => {
    const cards = goodCards();
    const swapped = { 'major-00': cards['cups-08'], 'cups-08': cards['major-00'] };
    expect(flagged('keyword', context(swapped))).toEqual(
      expect.arrayContaining(GOOD_IDS.flatMap((id) => [`${id}.upright`, `${id}.reversed`])),
    );
  });

  test.each(GOOD_IDS)('%s의 정방향과 역방향을 바꾸면 두 방향이 모두 keyword에 걸린다', (id) => {
    const cards = goodCards();
    const { upright, reversed } = cards[id];
    cards[id] = { upright: reversed, reversed: upright };
    expect(flagged('keyword', context(cards))).toEqual(
      expect.arrayContaining([`${id}.upright`, `${id}.reversed`]),
    );
  });
});

describe('명령', () => {
  let dir;

  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'content-'));
    cpSync(path.join(CONTENT_DIR, 'keywords.json'), path.join(dir, 'keywords.json'));
    write(goodCards());
  });
  afterEach(() => rmSync(dir, { recursive: true }));

  /** 카드를 파일별로 나눠 쓴다. */
  function write(cards) {
    for (const [file, content] of Object.entries(context(cards).files)) {
      writeFileSync(path.join(dir, `${file}.json`), JSON.stringify(content));
    }
  }
  function execute(run, ...args) {
    const stdout = [];
    const stderr = [];
    const code = run(args, {
      dir,
      write: (line) => stdout.push(line),
      warn: (line) => stderr.push(line),
    });
    return { code, stdout, stderr };
  }
  const check = (...args) => execute(runCheck, ...args);
  const preview = (...args) => execute(runPreview, ...args);
  const gzipSize = (file) => gzipSync(readFileSync(path.join(dir, `${file}.json`))).length;

  test('고른 카드만 검사하고, 통과하면 아무것도 쓰지 않는다', () => {
    expect(check('--cards', 'major-00,cups-08')).toEqual({ code: 0, stdout: [], stderr: [] });
    expect(check('--cards', 'major-00,cups-08,swords-10')).toMatchObject({
      code: 1,
      stdout: ['swords.json keys'],
    });
  });

  test('고른 파일만 검사한다', () => {
    const { code, stdout } = check('--file', 'major,cups');
    expect(code).toBe(1);
    expect(stdout).toHaveLength((78 - 14 * 3 - 2) * 14);
    expect(stdout).toContain('major-21.reversed.future keys');
    expect(stdout).toContain('cups-01.upright.general keys');
  });

  test('인자가 없으면 파일 5개를 모두 검사한다', () => {
    const { code, stdout } = check();
    expect(code).toBe(1);
    expect(stdout).toEqual(
      expect.arrayContaining(['wands.json keys', 'swords.json keys', 'pentacles.json keys']),
    );
  });

  test('위반마다 <단위> <규칙> 한 줄을 이름순으로 쓴다', () => {
    const cards = goodCards();
    const { topics } = cards['cups-08'].upright;
    cards['cups-08'].reversed.topics.love = topics.love.replace('떠날', '머물');
    cards['major-00'].upright.positions.past = '짧아요.';
    write(cards);
    const expected = [
      'cups-08.reversed.love pair',
      'cups-08.reversed.love sentence',
      'cups-08.upright.love sentence',
      'major-00.upright keyword',
      'major-00.upright.past length',
      'major-00.upright.past tense',
    ];
    expect(check('--cards', 'major-00,cups-08')).toEqual({ code: 1, stdout: expected, stderr: [] });

    const detailed = check('--cards', 'major-00,cups-08', '--detail');
    expect(detailed.stdout).toEqual(expected);
    expect(detailed.stderr).toContain('major-00.upright.past length 4자');
    expect(detailed.stderr.join('\n')).toMatch(
      /^pair 최대 0\.\d{3} cups-08\.upright\.love cups-08\.reversed\.love$/m,
    );
  });

  test('--detail은 맺음과 틀과 소품이 든 단위를 칸마다 세고, 결과는 바꾸지 않는다', () => {
    const cards = goodCards();
    const { upright, reversed } = cards['cups-08'];
    upright.topics.love = '화면만 보지 말고, 종이에 적어 보세요. 달력은 접어 두세요.';
    reversed.topics.love = '창문을 열면 바람이 들어와요. 익숙한 사람에게 보여 줄 장면, 그게 답이에요.';
    upright.topics.work = '서두르기보다 쉬어 가요. 창문을 열면, 바람이 들어와요.';
    reversed.topics.work = '커피 대신 물을 마셔요. 일이 끝난 거 아니면 앉아 있어도 괜찮아요?';
    upright.topics.money = '언젠가 알게 돼요.';
    reversed.topics.money = '한 끼쯤 쉬어도 돼요.';
    write(cards);
    const plain = check('--cards', 'cups-08');
    const detailed = check('--cards', 'cups-08', '--detail');
    expect(plain.stderr).toEqual([]);
    expect({ ...detailed, stderr: [] }).toEqual(plain);

    const report = (habit) => detailed.stderr.find((line) => line.startsWith(`${habit} `));
    const inTopics = (habit) => report(habit).match(/love \d+, work \d+, money \d+/)[0];
    expect(inTopics('-세요 맺음')).toBe('love 1, work 0, money 0');
    expect(inTopics('-(으)면 맺음')).toBe('love 0, work 1, money 0');
    expect(inTopics('허락 맺음')).toBe('love 0, work 1, money 1');
    expect(inTopics('물음')).toBe('love 0, work 1, money 0');
    expect(inTopics('맞세우기')).toBe('love 1, work 2, money 0');
    expect(inTopics('소품 적기')).toBe('love 1, work 0, money 0');
    expect(inTopics('소품 믿을 사람')).toBe('love 0, work 0, money 0');
    expect(report('소품 먹는 것')).toBe(
      '소품 먹는 것 1/14: general 0, love 0, work 0, money 1, past 0, present 0, future 0',
    );
  });

  test('--detail은 상한을 넘은 방향만 한 줄씩 알린다', () => {
    const cards = goodCards();
    const { upright, reversed } = cards['cups-08'];
    for (const side of [upright, reversed]) {
      side.general = '잔이 아니라 길을 봐요.';
      side.topics = { love: '물어보세요.', work: '걸어 보세요.', money: '창문을 열면 돼요.' };
      side.positions = { past: '떠났나요?', present: '쉬어도 괜찮아요.', future: '곧 올까요?' };
    }
    const overCaps = () => {
      write(cards);
      const { stderr } = check('--cards', 'cups-08', '--detail');
      return stderr.filter((line) => line.includes(' 상한 넘음: '));
    };
    expect(overCaps()).toEqual([]);

    upright.general = '잔을 두고 떠나는 카드예요. 길이 멀어요.';
    upright.topics.money = '세어 보세요.';
    upright.positions.future = '곧 쉬어도 늦지 않아요.';
    reversed.general = '미련일까요, 기쁨일까요?';
    reversed.topics.love = '달력에 적어 두기보다 전화를 걸어요.';
    reversed.topics.work = '싫은 게 아니라서 걸어 보세요.';
    reversed.positions.present = '밀물과 썰물은 달라요. 종이에 그려요.';
    expect(overCaps()).toEqual([
      'cups-08.upright 상한 넘음: 권하는 맺음 5/4, love work money 모두 -세요 3/2, 카드예요로 열기 1/0',
      'cups-08.reversed 상한 넘음: 이어 읽는 물음 2/0, 물음 3/2, 맞세우기 3/1, 소품 적기 2/1',
    ]);
  });

  test('--detail은 파일마다 뒤집힌 그림, past, future의 상한을 한 줄로 알린다', () => {
    const ids = CARD_IDS.slice(0, 4);
    const cards = Object.fromEntries(ids.map((id) => [id, goodCards()['major-00']]));
    for (const { upright, reversed } of Object.values(cards)) {
      upright.general = '거꾸로 흐르는 강을 봐요.';
      reversed.general = '그림이 거꾸로 서 있어요.';
      Object.assign(upright.positions, { past: '힘들었지만 배웠어요.', future: '곧 와요.' });
      Object.assign(reversed.positions, { past: '문이 있어도 쉬었나요?', future: '짐을 싸 두세요.' });
    }
    const fileLine = (...chosen) => {
      write(cards);
      return check('--cards', chosen.join(','), '--detail').stderr.at(-1);
    };
    expect(fileLine(...ids)).toBe(
      'major.json 파일 상한: 뒤집힌 그림 4/3 넘음, past 고생+얻은 것 4/4, past 물음 4/2 넘음, future 해 두세요 4/2 넘음',
    );
    // 몫이 한 칸보다 작아도 한 칸은 허용한다.
    expect(fileLine(ids[0])).toBe(
      'major.json 파일 상한: 뒤집힌 그림 1/3, past 고생+얻은 것 1/1, past 물음 1/1, future 해 두세요 1/1',
    );

    const [first, second] = Object.values(cards);
    first.reversed.general = '바보가 짐을 떨어뜨렸어요.';
    Object.assign(first.reversed.positions, { past: '아팠어도 웃었어요.', future: '곧 쉬어요.' });
    Object.assign(second.reversed.positions, { past: '즐거웠어요.', future: '머지않아 만나요.' });
    expect(fileLine(...ids)).toBe(
      'major.json 파일 상한: 뒤집힌 그림 3/3, past 고생+얻은 것 5/4 넘음, past 물음 2/2, future 해 두세요 2/2',
    );
  });

  test('--detail의 셈은 위반이 없는 문장의 종료 코드를 바꾸지 않는다', () => {
    const { code, stdout, stderr } = check('--cards', 'major-00,cups-08', '--detail');
    expect({ code, stdout }).toEqual({ code: 0, stdout: [] });
    expect(stderr).toContainEqual(expect.stringMatching(/^-세요 맺음 [1-9]\d*\/28: general /));
  });

  test('읽을 수 없는 JSON은 파일 이름으로 알린다', () => {
    writeFileSync(path.join(dir, 'cups.json'), '{');
    expect(check('--cards', 'major-00,cups-08').stdout).toEqual(['cups.json keys']);
  });

  test('--max-gzip은 고른 파일의 gzip 합계를 검사한다', () => {
    const cards = ['--cards', 'major-00,cups-08'];
    const total = gzipSize('major') + gzipSize('cups');
    expect(check(...cards, '--max-gzip', String(total)).code).toBe(0);
    expect(check(...cards, '--max-gzip', String(total - 1))).toMatchObject({
      code: 1,
      stdout: ['(total) gzip'],
    });
    expect(check('--cards', 'major-00', '--max-gzip', String(gzipSize('major'))).code).toBe(0);
    expect(check(...cards, '--max-gzip', '36,000').code).toBe(1);
  });

  test.each([
    [['--file', '']],
    [['--file', 'majors']],
    [['--file', 'major,majors']],
    [['--cards', '']],
    [['--cards', 'major-22']],
    [['--cards', 'major-00,cups-8']],
    [['--file', 'major', '--cards', 'cups-08']],
  ])('대상이 없으면 이유를 알리고 1로 끝난다: %j', (args) => {
    const { code, stdout, stderr } = check(...args);
    expect({ code, stdout }).toEqual({ code: 1, stdout: [] });
    expect(stderr).toEqual([expect.stringContaining('검사할 대상이 없어요')]);
  });

  test('명령으로 실행하면 종료 코드가 전달된다', () => {
    const script = path.join(import.meta.dirname, 'check.mjs');
    const { status, stderr } = spawnSync(process.execPath, [script, '--cards', 'major-22'], {
      encoding: 'utf8',
    });
    expect(status).toBe(1);
    expect(stderr).toBe('검사할 대상이 없어요: major-22\n');
  });

  test('preview는 자리 문장, 전반, 연애, 일, 금전 순서로 세 장을 잇는다', () => {
    const { 'major-00': fool, 'cups-08': cup } = goodCards();
    const { code, stdout } = preview(
      ...['--past', 'major-00', '--present', 'cups-08:reversed', '--future', 'major-00'],
    );
    expect(code).toBe(0);
    const common = ({ general, topics }) => [
      `전반: ${general}`,
      `연애: ${topics.love}`,
      `일: ${topics.work}`,
      `금전: ${topics.money}`,
    ];
    expect(stdout.join('\n').split('\n')).toEqual([
      '[과거] major-00 정방향',
      `자리: ${fool.upright.positions.past}`,
      ...common(fool.upright),
      '',
      '[현재] cups-08 역방향',
      `자리: ${cup.reversed.positions.present}`,
      ...common(cup.reversed),
      '',
      '[미래] major-00 정방향',
      `자리: ${fool.upright.positions.future}`,
      ...common(fool.upright),
    ]);
  });

  test.each([
    ['love', '연애'],
    ['work', '일'],
    ['money', '금전'],
  ])('preview --topic %s는 카드마다 자리 문장, 전반, 고른 주제만 보여 준다', (topic, label) => {
    const { 'major-00': fool, 'cups-08': cup } = goodCards();
    const { code, stdout } = preview(
      ...['--past', 'major-00', '--present', 'cups-08:reversed', '--future', 'major-00:reversed'],
      ...['--topic', topic],
    );
    expect(code).toBe(0);
    expect(stdout.join('\n').split('\n')).toEqual([
      '[과거] major-00 정방향',
      `자리: ${fool.upright.positions.past}`,
      `전반: ${fool.upright.general}`,
      `${label}: ${fool.upright.topics[topic]}`,
      '',
      '[현재] cups-08 역방향',
      `자리: ${cup.reversed.positions.present}`,
      `전반: ${cup.reversed.general}`,
      `${label}: ${cup.reversed.topics[topic]}`,
      '',
      '[미래] major-00 역방향',
      `자리: ${fool.reversed.positions.future}`,
      `전반: ${fool.reversed.general}`,
      `${label}: ${fool.reversed.topics[topic]}`,
    ]);
  });

  test('preview는 오늘의 카드를 자리 문장 없이 보여 준다', () => {
    const { code, stdout } = preview('--daily', 'cups-08');
    expect(code).toBe(0);
    expect(stdout.join('\n').split('\n').map((line) => line.split(':')[0])).toEqual([
      '[오늘의 카드] cups-08 정방향',
      '전반',
      '연애',
      '일',
      '금전',
    ]);
  });

  test('preview는 없는 문장의 이름을 모두 알리고 1로 끝난다', () => {
    const cards = goodCards();
    delete cards['major-00'].upright.positions.past;
    write(cards);
    expect(
      preview('--past', 'major-00', '--present', 'cups-08:reversed', '--future', 'swords-10'),
    ).toEqual({
      code: 1,
      stdout: [],
      stderr: [
        `아직 없는 문장이에요: major-00.upright.past, ${['future', 'general', 'love', 'work', 'money']
          .map((slot) => `swords-10.upright.${slot}`)
          .join(', ')}`,
      ],
    });
  });

  test.each([
    [['--daily', 'major-22']],
    [['--daily', 'major-00:sideways']],
    [['--daily', 'major-00', '--past', 'major-00']],
    [['--past', 'major-00']],
    [['--topic', 'love']],
    [['--daily', 'major-00', '--topic', 'love']],
    ...['general', 'luck', ''].map((topic) => [
      ['--past', 'major-00', '--present', 'cups-08', '--future', 'major-00', '--topic', topic],
    ]),
    [[]],
  ])('preview는 잘못된 인자 %j에 1로 끝난다', (args) => {
    const { code, stdout, stderr } = preview(...args);
    expect({ code, stdout }).toEqual({ code: 1, stdout: [] });
    expect(stderr).toHaveLength(1);
  });
});
