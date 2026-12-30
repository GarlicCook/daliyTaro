import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// 구조 규칙 4개. 예제 시험은 scripts/lint-rules.test.mjs에 있다.
// 뒤에 오는 블록은 같은 이름의 규칙을 합치지 않고 통째로 바꾸므로, 예외 블록에는 남길 금지 항목을 다시 적는다.

const MATH_RANDOM = {
  object: 'Math',
  property: 'random',
  message: '난수는 src/domain/random.ts의 RandomSource로 받으세요.',
};
const DATE_NOW = {
  object: 'Date',
  property: 'now',
  message: '현재 시각은 src/domain/clock.ts에서만 읽으세요.',
};
const NEW_DATE = {
  selector: 'NewExpression[callee.name="Date"][arguments.length=0]',
  message: DATE_NOW.message,
};
const CRYPTO = { name: 'crypto', message: MATH_RANDOM.message };
const WEB_STORAGE = ['localStorage', 'sessionStorage'].map((name) => ({
  name,
  message: '브라우저 저장소는 src/storage/에서만 쓰세요.',
}));

const forbidGlobals = (names) => ({
  'no-restricted-globals': ['error', { globals: names, checkGlobalObject: true }],
});

// 정적 import와 import()를 함께 막는다. regex의 \u002F는 '/'로, esquery 선택자 안에서도 쓸 수 있는 표기다.
const forbidImports = (regex, message, otherSyntax = [NEW_DATE]) => ({
  'no-restricted-imports': ['error', { patterns: [{ regex, message }] }],
  'no-restricted-syntax': [
    'error',
    ...otherSyntax,
    { selector: `ImportExpression[source.value=/${regex}/]`, message },
  ],
});
const REACT_AND_SCREENS = [
  String.raw`^react(-dom)?(\u002F|$)|(^|\u002F)(\.\.|src)\u002F(ui|features)(\u002F|$)`,
  '규칙과 저장 계층은 React와 화면 코드를 모르게 두세요.',
];
const CONTENT = [
  String.raw`(^|\u002F)(\.\.|src)\u002Fcontent(\u002F|$)`,
  '해석은 src/interpretation/으로만 얻으세요.',
];

export default defineConfig([
  globalIgnores(['dist/', '.gate/', '.omc/', 'test-results/', 'playwright-report/']),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: { 'no-restricted-properties': ['error', MATH_RANDOM] },
  },
  {
    files: ['**/*.{js,mjs}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
    // checkGlobalObject가 window.localStorage를 알아보려면 window가 선언되어 있어야 한다.
    languageOptions: { globals: globals.browser },
    rules: {
      'no-restricted-properties': ['error', MATH_RANDOM, DATE_NOW],
      'no-restricted-syntax': ['error', NEW_DATE],
      ...forbidGlobals([CRYPTO, ...WEB_STORAGE]),
    },
  },
  {
    files: ['src/{domain,storage,interpretation,content}/**'],
    rules: forbidImports(...REACT_AND_SCREENS),
  },
  {
    files: ['src/features/{daily,spread,reading}/**'],
    rules: forbidImports(...CONTENT),
  },
  {
    files: ['src/domain/clock.ts'],
    rules: {
      'no-restricted-properties': ['error', MATH_RANDOM],
      ...forbidImports(...REACT_AND_SCREENS, []),
    },
  },
  {
    files: ['src/domain/random.ts'],
    rules: forbidGlobals(WEB_STORAGE),
  },
  {
    files: ['src/storage/**'],
    rules: forbidGlobals([CRYPTO]),
  },
]);
