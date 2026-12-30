// 글꼴 두 스크립트가 함께 쓰는 경로와, 글꼴마다 꼭 있어야 하는 글자를 정하는 규칙.
import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { digest, readIfPresent } from '../images/rules.mjs';

export const FOLDER = 'src/assets/fonts';
export const COVERAGE = `${FOLDER}/coverage.json`;
export const outputPath = (font) => `${FOLDER}/${font}.woff2`;

/** 제목 글꼴로 보일 수 있는 문구는 이 파일들에만 있다(src/ui/titles.ts의 TitleSource, 앱 이름). */
const TITLE_FILES = ['src/config.ts', 'src/domain/cards.ts', 'src/ui/titles.ts'];

const range = (first, last) => Array.from({ length: last - first + 1 }, (_, index) => first + index);

/** 질문처럼 미리 알 수 없는 글을 위해 본문 글꼴에 늘 넣는 글자. 낱자모는 한글을 입력하는 도중에 보인다. */
const COMMON = [
  String.fromCharCode(...range(0x20, 0x7e), ...range(0x3131, 0x3163)),
  // KS X 1001의 한글 2,350자
  new TextDecoder('euc-kr').decode(
    Uint8Array.from(range(0xb0, 0xc8).flatMap((row) => range(0xa1, 0xfe).flatMap((cell) => [row, cell]))),
  ),
];

/** 소스에서 화면에 나올 수 있는 글: 문자열과 JSX의 글. 주석은 뺀다. */
function textsIn(file) {
  const texts = [];
  const visit = (node) => {
    const isText =
      ts.isStringLiteralLike(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddleOrTemplateTail(node) ||
      ts.isJsxText(node);
    if (isText) texts.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest));
  return texts;
}

/** 글꼴 이름마다 있어야 하는 글자. 코드 순서로 늘어놓은 문자열 */
export function requiredCharacters(root) {
  const find = (pattern) => globSync(pattern, { cwd: root }).map((file) => path.join(root, file));
  const sources = find('src/**/*.{ts,tsx}').filter((file) => !/\.test\.|fixtures\.ts$/.test(file));
  // 쓰는 중이라 JSON이 아직 온전하지 않아도 글자는 셀 수 있도록 원문을 그대로 읽는다.
  const content = find('content/ko/*.json')
    .filter((file) => path.basename(file) !== 'keywords.json')
    .map((file) => readFileSync(file, 'utf8'));
  const titles = TITLE_FILES.flatMap((file) => textsIn(path.join(root, file)));
  return {
    'gowun-dodum': sortedCharacters([...COMMON, ...sources.flatMap(textsIn), ...content]),
    'song-myung': sortedCharacters(titles),
  };
}

function sortedCharacters(texts) {
  const characters = new Set(texts.join(''));
  // 줄바꿈 같은 제어 문자는 글꼴에 없어도 된다.
  return [...characters]
    .filter((character) => character >= ' ')
    .sort((a, b) => a.codePointAt(0) - b.codePointAt(0))
    .join('');
}

/** 아직 만들지 않았으면 빈 객체 */
export function readCoverage(root) {
  const text = readIfPresent(path.join(root, COVERAGE));
  return text ? JSON.parse(text) : {};
}

/** 필요한 글자 가운데 글꼴에 없는 것. coverage.json에 적힌 파일과 실제 파일이 다르면 null */
export function missingCharacters(root, font, required, coverage = readCoverage(root)) {
  const file = readIfPresent(path.join(root, outputPath(font)));
  if (!file || digest('sha256', file) !== coverage[font]?.sha256) return null;
  const covered = new Set(coverage[font].characters);
  return [...required].filter((character) => !covered.has(character));
}
