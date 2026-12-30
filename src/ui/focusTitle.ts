/** 초점이 있던 버튼이 사라질 때 초점을 h1로 옮긴다. 그냥 두면 키보드 사용자는 문서 맨 앞에서 다시 시작한다. */
export function focusTitle(options?: FocusOptions) {
  document.querySelector('h1')?.focus(options);
}
