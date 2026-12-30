// 도구가 남긴 보고서에서 실패 이름만 뽑는다. 실패가 없으면 빈 배열을 돌려준다.
// 이름에는 실행할 때마다 바뀌는 값(시간, 개수, 줄 번호, 절대 경로, 오류 본문)을 넣지 않는다.
// 읽을 수 없는 보고서에서는 예외가 나며, 부르는 쪽이 (runner error)로 바꾼다.
import path from 'node:path';

export const RUNNER_ERROR = '(runner error)';
const NO_TESTS = '(no tests)';

export function parseTsc(text) {
  return text.split('\n').flatMap((line) => {
    const inFile = /^(.+?)\(\d+,\d+\): error (TS\d+):/.exec(line);
    if (inFile) return [`${inFile[1]} ${inFile[2]}`];
    const inProject = /^error (TS\d+):/.exec(line);
    return inProject ? [`tsconfig.json ${inProject[1]}`] : [];
  });
}

export function parseEslint(text, root) {
  return JSON.parse(text).flatMap(({ filePath, messages }) =>
    messages.map(({ ruleId }) => `${path.relative(root, filePath)} ${ruleId ?? '(parse error)'}`),
  );
}

/** scripts/의 검사기가 쓰는 `<대상> <규칙>` 줄. 같은 로그에 섞인 경고와 예외 내용은 버린다. */
export function parseCheck(text) {
  return text.split('\n').filter((line) => /^[\w./()-]+ [a-z][a-z-]*$/.test(line));
}

export function parseVitest(text, root) {
  const files = JSON.parse(text).testResults;
  if (files.length === 0) return [NO_TESTS];
  return files.flatMap(({ name, status, assertionResults }) => {
    const file = path.relative(root, name);
    if (status === 'failed' && assertionResults.length === 0) return [`${file} (load error)`];
    return assertionResults.flatMap((test) =>
      failureOf([file, ...test.ancestorTitles, test.title], test.status, 'passed', 'failed'),
    );
  });
}

export function parsePlaywright(text) {
  const report = JSON.parse(text);
  const tests = report.suites.flatMap((suite) => collectPlaywrightTests(suite, []));
  const failures = tests.flatMap(({ titles, status }) =>
    failureOf(titles, status, 'expected', 'unexpected'),
  );
  if (report.errors.length > 0) return [...failures, RUNNER_ERROR];
  return tests.length === 0 ? [NO_TESTS] : failures;
}

function collectPlaywrightTests(suite, parents) {
  const titles = [...parents, suite.title];
  return [
    ...(suite.specs ?? []).flatMap((spec) =>
      spec.tests.map(({ projectName, status }) => ({
        titles: [`[${projectName}] ${titles[0]}`, ...titles.slice(1), spec.title],
        status,
      })),
    ),
    ...(suite.suites ?? []).flatMap((child) => collectPlaywrightTests(child, titles)),
  ];
}

/** 통과가 아니면 모두 실패다. 실패 말고 다른 상태(skipped, todo 등)는 이름 뒤에 적는다. */
function failureOf(titles, status, passed, failed) {
  if (status === passed) return [];
  const name = titles.join(' > ');
  return [status === failed ? name : `${name} (${status})`];
}
