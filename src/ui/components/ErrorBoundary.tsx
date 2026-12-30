import { Component, type ReactNode } from 'react';
import { version } from '../../../package.json';
import { TITLES } from '../titles.ts';
import { Title } from './Title.tsx';

interface ErrorBoundaryProps {
  children: ReactNode;
  /** 제목 위에 둘 안내. 다시 열어도 같은 버전이 멈추면 새 버전으로 바꾸는 길이 여기뿐이다. */
  notice?: ReactNode;
  onReopen?: () => void;
}

/** 같은 화면에서 다시 멈추지 않도록 첫 화면으로 돌아가 앱을 새로 읽는다. */
function reopenApp() {
  history.replaceState(null, '', '#/');
  location.reload();
}

/** 그리다가 난 예외를 받아 빈 화면 대신 안내를 보여 준다. 오류 내용에는 질문이 섞일 수 있어 이름만 적는다. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, { errorName: string | null }> {
  state = { errorName: null };

  static getDerivedStateFromError(error: unknown) {
    return { errorName: error instanceof Error ? error.name : typeof error };
  }

  render() {
    const { children, notice, onReopen = reopenApp } = this.props;
    const { errorName } = this.state;
    if (errorName === null) return children;
    return (
      <main className="screen">
        {notice}
        <Title of={TITLES.crashed} />
        <div className="paper" role="alert">
          <p>앱에 문제가 생겨 멈췄어요. 저장된 기록은 지우지 않았어요.</p>
        </div>
        <div className="actions">
          <button type="button" className="primary" onClick={onReopen}>
            다시 열기
          </button>
        </div>
        <details>
          <summary>오류 정보</summary>
          <p>오류 이름: {errorName}</p>
          <p>앱 버전: {version}</p>
        </details>
      </main>
    );
  }
}
