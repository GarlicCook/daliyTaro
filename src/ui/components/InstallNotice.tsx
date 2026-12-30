/** 홈 화면에 추가해 연 앱인지. navigator.standalone은 iOS에만 있다. */
const isInstalled = () =>
  window.matchMedia?.('(display-mode: standalone)').matches ||
  (navigator as { standalone?: boolean }).standalone === true;

/** 홈 화면 추가 안내. 이미 설치된 앱에서는 권하지 않고 기록이 나뉜다는 것만 알린다. 담는 상자는 부르는 화면이 정한다. */
export function InstallNotice() {
  if (isInstalled()) {
    return <p>iPhone과 iPad에서는 Safari에서 쓰던 기록이 이 앱으로 옮겨지지 않아요.</p>;
  }
  return (
    <>
      <p>
        브라우저의 공유 버튼이나 메뉴에서 ‘홈 화면에 추가’를 고르면 다음부터 앱처럼 열 수 있어요.
      </p>
      <p>
        iPhone과 iPad의 Safari에서는 이 앱을 한동안 쓰지 않으면 기록이 지워질 수 있어요. 홈 화면 앱은
        기록을 따로 보관하고 Safari에서 쓰던 기록은 옮겨지지 않으니, 처음부터 홈 화면에 추가해 쓰는
        편이 좋아요.
      </p>
    </>
  );
}
