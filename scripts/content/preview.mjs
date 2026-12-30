// 카드의 문장을 결과 화면과 같은 순서로 이어 한 편의 풀이로 보여 준다.
// 사용법: node scripts/content/preview.mjs --past major-00 --present cups-08 --future swords-10
//         node scripts/content/preview.mjs --past major-00 --present cups-08 --future swords-10 --topic love
//         node scripts/content/preview.mjs --daily major-00:reversed
//   --topic은 3카드 화면처럼 카드마다 자리 문장, 전반, 고른 주제 하나만 보여 준다.
//   카드 id 뒤에 :reversed를 붙이면 역방향이다. 문장이 하나라도 없으면 이름을 알리고 종료 코드 1로 끝난다.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { CONTENT_DIR } from './check.mjs';
import { CARD_IDS, collectUnits, fileOf } from './rules.mjs';

const POSITIONS = { past: '과거', present: '현재', future: '미래' };
const COMMON = { general: '전반', love: '연애', work: '일', money: '금전' };
const TOPICS = ['love', 'work', 'money'];
const ORIENTATIONS = { upright: '정방향', reversed: '역방향' };
const USAGE =
  '--daily 하나, 또는 --past, --present, --future 셋에 카드를 적어 주세요. 셋에는 --topic love, work, money 가운데 하나를 더할 수 있어요.';

function readCards(dir, file) {
  const source = path.join(dir, `${file}.json`);
  return existsSync(source) ? JSON.parse(readFileSync(source, 'utf8')) : {};
}

/** 종료 코드를 돌려준다. */
export function run(args, { dir = CONTENT_DIR, write = console.log, warn = console.error } = {}) {
  const {
    values: { topic, ...values },
  } = parseArgs({
    args,
    options: {
      daily: { type: 'string' },
      past: { type: 'string' },
      present: { type: 'string' },
      future: { type: 'string' },
      topic: { type: 'string' },
    },
  });
  const isDaily = values.daily !== undefined;
  const places = isDaily ? ['daily'] : Object.keys(POSITIONS);
  const slots = topic === undefined ? Object.keys(COMMON) : ['general', topic];
  if (
    Object.keys(values).length !== places.length ||
    places.some((place) => !values[place]) ||
    (topic !== undefined && (isDaily || !TOPICS.includes(topic)))
  ) {
    warn(USAGE);
    return 1;
  }

  const drawn = places.map((place) => {
    const [id, orientation = 'upright'] = values[place].split(':');
    return { place, id, orientation };
  });
  const wrong = drawn.filter(
    ({ id, orientation }) => !CARD_IDS.includes(id) || !Object.hasOwn(ORIENTATIONS, orientation),
  );
  if (wrong.length > 0) {
    warn(`없는 카드예요: ${wrong.map(({ place }) => values[place]).join(', ')}`);
    return 1;
  }

  const files = Object.fromEntries(
    drawn.map(({ id }) => [fileOf(id), readCards(dir, fileOf(id))]),
  );
  const units = collectUnits(
    files,
    drawn.map(({ id }) => id),
  );
  const textOf = new Map(units.map(({ name, text }) => [name, text]));

  const reading = drawn.map(({ place, id, orientation }) => ({
    heading: `[${POSITIONS[place] ?? '오늘의 카드'}] ${id} ${ORIENTATIONS[orientation]}`,
    parts: [...(isDaily ? [] : [place]), ...slots].map((slot) => ({
      label: COMMON[slot] ?? '자리',
      name: `${id}.${orientation}.${slot}`,
    })),
  }));
  const missing = reading
    .flatMap(({ parts }) => parts.map(({ name }) => name))
    .filter((name) => !textOf.get(name));
  if (missing.length > 0) {
    warn(`아직 없는 문장이에요: ${missing.join(', ')}`);
    return 1;
  }

  write(
    reading
      .map(({ heading, parts }) =>
        [heading, ...parts.map(({ label, name }) => `${label}: ${textOf.get(name)}`)].join('\n'),
      )
      .join('\n\n'),
  );
  return 0;
}

if (import.meta.main) process.exitCode = run(process.argv.slice(2));
