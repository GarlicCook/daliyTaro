import { useEffect, useRef } from 'react';

/** 링크를 눌러 떠난 화면의 history.state. 새로고침해도 남는다. */
interface LeftScreen {
  leftBy: string;
  scrollY: number;
}

function rememberLink(event: MouseEvent) {
  // 새 탭으로 여는 클릭은 이 화면을 떠나지 않는다.
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
  if (!link) return;
  const left: LeftScreen = { leftBy: link.getAttribute('href')!, scrollY: window.scrollY };
  // 화면이 따로 적어 둔 것(기록 화면의 개수)은 남긴다.
  history.replaceState({ ...history.state, ...left }, '');
  // 여기로 돌아올 때의 스크롤은 아래에서 되살린다. 브라우저에도 맡기면 떠나는 화면이 먼저 스크롤된 채 한순간 보인다.
  history.scrollRestoration = 'manual';
}

/** 새로고침한 화면의 스크롤은 브라우저가 되살린다. */
function restoreAfterReload() {
  history.scrollRestoration = 'auto';
}

/** 새 화면으로 가면 맨 위의 h1로, 뒤로 가면 떠날 때 누른 링크와 스크롤 위치로 초점을 옮긴다. */
export function useNavigationFocus(location: string) {
  const shown = useRef(location);

  useEffect(() => {
    // 라우터가 주소를 바꾸기 전에 적어야 떠나는 화면에 남는다.
    document.addEventListener('click', rememberLink, true);
    window.addEventListener('pagehide', restoreAfterReload);
    return () => {
      document.removeEventListener('click', rememberLink, true);
      window.removeEventListener('pagehide', restoreAfterReload);
    };
  }, []);

  useEffect(() => {
    if (shown.current === location) return;
    shown.current = location;
    // 풀이는 받아 둔 것이어도 화면보다 한 박자 늦게 들어온다. 다 들어와 화면이 길어진 뒤, 그리기 직전에 옮긴다.
    const frame = requestAnimationFrame(() => {
      const left = history.state as LeftScreen | null;
      const link =
        left && document.querySelector<HTMLElement>(`a[href=${JSON.stringify(left.leftBy)}]`);
      window.scrollTo(0, link ? left.scrollY : 0);
      (link ?? document.querySelector('h1'))?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [location]);
}
