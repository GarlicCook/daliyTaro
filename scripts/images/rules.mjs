// 그림 네 스크립트가 함께 쓰는 경로, Commons 이름 규칙, 라이선스 조건, 변환 설정.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { CARDS } from '../../src/domain/cards.ts';

export { CARDS };

export const ROOT = path.resolve(import.meta.dirname, '../..');
export const MANIFEST = 'assets/cards-manifest.json';
export const ATTRIBUTION = 'public/ATTRIBUTION.txt';
export const CARD_BACK = { source: 'assets/card-back.svg', output: 'public/card-back.svg' };
export const originalPath = (cardId) => `assets/cards-original/${cardId}.jpeg`;
export const outputPath = (cardId) => `public/cards/${cardId}.avif`;

export const OUTPUT = { width: 560, height: 960, trim: 0.012, quality: 50, effort: 2 };

/** 변환본이 어느 원본과 설정에서 나왔는지. manifest의 outputSource와 다르면 다시 변환한다. */
export const outputSource = (sha1) =>
  `${sha1} trim=${OUTPUT.trim}+scanner cover=${OUTPUT.width}x${OUTPUT.height} avif q=${OUTPUT.quality} effort=${OUTPUT.effort}`;

const MAJOR_NAMES = [
  'Fool',
  'Magician',
  'High Priestess',
  'Empress',
  'Emperor',
  'Hierophant',
  'Lovers',
  'Chariot',
  'Strength',
  'Hermit',
  'Wheel of Fortune',
  'Justice',
  'Hanged Man',
  'Death',
  'Temperance',
  'Devil',
  'Tower',
  'Star',
  'Moon',
  'Sun',
  'Judgement',
  'World',
];
const SUIT_NAMES = { wands: 'Wands', cups: 'Cups', swords: 'Swords', pentacles: 'Pentacles' };

export function commonsTitle({ suit, rank }) {
  const number = String(rank).padStart(2, '0');
  const name = suit ? `${SUIT_NAMES[suit]} ${number}` : `${number} ${MAJOR_NAMES[rank]}`;
  return `File:RWS1909 - ${name}.jpeg`;
}

export const descriptionUrl = (title) =>
  `https://commons.wikimedia.org/wiki/${title.replaceAll(' ', '_')}`;

/** 저장소에 넣어도 되는 파일의 조건. manifest 항목 하나를 받는다. */
export const isLicensed = ({ license, licenseCode, artist, description }) =>
  license === 'Public domain' &&
  licenseCode === 'pd' &&
  artist.includes('Pamela Colman Smith') &&
  description.includes('1909');

export const digest = (algorithm, data) => createHash(algorithm).update(data).digest('hex');

/** 읽을 수 없으면 null */
export function readIfPresent(file) {
  try {
    return readFileSync(file);
  } catch {
    return null;
  }
}

/** 중간에 멈춰도 반쯤 쓴 파일이 남지 않도록 옆에 쓴 뒤 이름을 바꾼다. */
export function writeAtomic(file, data) {
  mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  writeFileSync(temporary, data);
  renameSync(temporary, file);
}

/** 아직 없으면 빈 목록. 깨진 파일이면 예외가 난다. */
export function readManifest(root = ROOT) {
  const text = readIfPresent(path.join(root, MANIFEST));
  return text ? JSON.parse(text) : [];
}

/** 항목을 cards.ts의 순서로 쓴다. */
export function writeManifest(entries) {
  const byId = new Map(entries.map((entry) => [entry.cardId, entry]));
  const sorted = CARDS.flatMap(({ id }) => byId.get(id) ?? []);
  writeAtomic(path.join(ROOT, MANIFEST), `${JSON.stringify(sorted, null, 2)}\n`);
}
