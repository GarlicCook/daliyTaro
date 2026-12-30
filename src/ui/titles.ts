import type { CardMeta } from '../domain/cards.ts';

/** 제목 글꼴로 보여 주는 문구 전부. 더하거나 고친 뒤 `node scripts/fonts/subset.mjs`를 실행한다. */
export const TITLES = {
  daily: '오늘의 카드',
  spread: '세 장 뽑기',
  reading: '카드 풀이',
  history: '리딩 기록',
  cards: '카드 도감',
  about: '앱 정보',
  notFound: '없는 화면이에요',
  crashed: '화면을 열지 못했어요',

  aboutPurpose: '읽기 전에',
  aboutStorage: '기록과 저장',
  aboutInstall: '홈 화면 앱',
  aboutPictures: '카드 그림',
  aboutFonts: '글꼴',

  past: '과거',
  present: '현재',
  future: '미래',
  place: '이 자리의 뜻',
  general: '전반',
  love: '연애',
  work: '일',
  money: '금전',
  summary: '한눈에 보기',

  major: '메이저',
  wands: '완드',
  cups: '컵',
  swords: '소드',
  pentacles: '펜타클',

  discardBackup: '백업을 지울까요?',
  deleteReading: '이 기록을 지울까요?',
  deleteAllReadings: '기록을 모두 지울까요?',
} as const;

export type TitleText = (typeof TITLES)[keyof typeof TITLES];

/** 제목 글꼴에는 필요한 글자만 있으므로 위의 문구나 카드 이름만 제목이 될 수 있다. */
export type TitleSource = TitleText | CardMeta;

export const titleOf = (source: TitleSource): string =>
  typeof source === 'string' ? source : source.nameKo;
