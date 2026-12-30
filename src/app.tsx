import { Link, Route, Router, Switch } from 'wouter';
import { useHashLocation } from 'wouter/use-hash-location';
import styles from './app.module.css';
import { APP_NAME } from './config.ts';
import { AboutScreen } from './features/about/AboutScreen.tsx';
import { DailyScreen } from './features/daily/DailyScreen.tsx';
import { CardScreen } from './features/encyclopedia/CardScreen.tsx';
import { EncyclopediaScreen } from './features/encyclopedia/EncyclopediaScreen.tsx';
import { HistoryScreen } from './features/history/HistoryScreen.tsx';
import { ReadingScreen } from './features/reading/ReadingScreen.tsx';
import { SpreadScreen } from './features/spread/SpreadScreen.tsx';
import type { Pwa } from './pwa/register.ts';
import { UpdateNotice } from './pwa/UpdateNotice.tsx';
import type { DraftStore } from './storage/draft.ts';
import type { Store } from './storage/store.ts';
import { Nav } from './ui/components/Nav.tsx';
import { StorageNotice } from './ui/components/StorageNotice.tsx';
import { Title } from './ui/components/Title.tsx';
import { TITLES } from './ui/titles.ts';
import { useNavigationFocus } from './ui/useNavigationFocus.ts';

interface AppProps {
  store: Store;
  drafts: DraftStore;
  pwa: Pwa;
}

export function App({ store, drafts, pwa }: AppProps) {
  const [location] = useHashLocation();
  useNavigationFocus(location);
  return (
    <Router hook={useHashLocation}>
      <div className={styles.shell}>
        <header className={styles.top}>
          <p className={styles.appName}>{APP_NAME}</p>
          <Nav />
        </header>
        <main className="screen">
          <StorageNotice store={store} />
          <UpdateNotice pwa={pwa} store={store} />
          <Switch>
            <Route path="/">
              <DailyScreen store={store} />
            </Route>
            <Route path="/spread">
              <SpreadScreen store={store} drafts={drafts} />
            </Route>
            <Route path="/reading/:id">
              {({ id }) => <ReadingScreen key={id} store={store} id={id} />}
            </Route>
            <Route path="/history">
              <HistoryScreen store={store} />
            </Route>
            <Route path="/cards">
              <EncyclopediaScreen />
            </Route>
            <Route path="/cards/:id">
              {({ id }) => <CardScreen key={id} id={id} />}
            </Route>
            <Route path="/about">
              <AboutScreen store={store} pwa={pwa} />
            </Route>
            <Route>
              <NotFound />
            </Route>
          </Switch>
        </main>
        <Ground isAbout={location === '/about'} />
      </div>
    </Router>
  );
}

function NotFound() {
  return (
    <div className={styles.short}>
      <Title of={TITLES.notFound} />
      <p>주소가 바뀌었거나 잘못 적힌 것 같아요.</p>
      <Link href="/" className="button primary">
        첫 화면으로 가기
      </Link>
    </div>
  );
}

/** 화면 맨 아래의 산과 땅. 정보 화면에는 같은 내용이 있어 안내를 넣지 않는다. */
function Ground({ isAbout }: { isAbout: boolean }) {
  return (
    <footer className={styles.ground}>
      {!isAbout && (
        <div className={styles.footnote}>
          <p>오락과 성찰을 위한 풀이예요. 의료, 법률, 투자 판단을 대신하지 않아요.</p>
          <Link href="/about" className="link">
            앱 정보
          </Link>
        </div>
      )}
    </footer>
  );
}
