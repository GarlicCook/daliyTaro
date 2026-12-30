import { Fragment, type ReactNode, useSyncExternalStore } from 'react';
import { version } from '../../../package.json';
import type { Pwa, PwaState } from '../../pwa/register.ts';
import { SCHEMA_VERSION } from '../../storage/migrations.ts';
import type { Store, StoreMode } from '../../storage/store.ts';
import { InstallNotice } from '../../ui/components/InstallNotice.tsx';
import { SectionTitle, Title } from '../../ui/components/Title.tsx';
import { TITLES, type TitleText } from '../../ui/titles.ts';
import { useStore } from '../../ui/useStore.ts';
import styles from './AboutScreen.module.css';

const STORAGE_MODES: Record<StoreMode, string> = {
  normal: '이 기기의 브라우저에 저장해요.',
  memory: '이 창에만 잠시 두고, 창을 닫으면 사라져요.',
  'read-only': '저장된 기록이 이 앱보다 새로운 버전이라 열지 않았어요. 새 기록은 저장되지 않아요.',
};

const OFFLINE_READY = '준비됐어요. 인터넷이 끊겨도 쓸 수 있어요.';
const OFFLINE_STATES: Record<PwaState, string> = {
  none: '아직 준비되지 않았어요. 지금은 인터넷에 연결되어 있어야 해요.',
  ready: OFFLINE_READY,
  waiting: '새 버전이 대기하고 있어요. 업데이트하면 바뀌어요.',
  replaced: OFFLINE_READY,
};

function Section({ title, children }: { title: TitleText; children: ReactNode }) {
  return (
    <section className={`paper ${styles.section}`}>
      <SectionTitle of={title} />
      {children}
    </section>
  );
}

function Facts({ of }: { of: Record<string, ReactNode> }) {
  return (
    <dl className={styles.facts}>
      {Object.entries(of).map(([name, value]) => (
        <Fragment key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}

export function AboutScreen({ store, pwa }: { store: Store; pwa: Pwa }) {
  const { mode, readings } = useStore(store);
  const pwaState = useSyncExternalStore(pwa.subscribe, pwa.getSnapshot);
  return (
    <>
      <Title of={TITLES.about} />
      <Section title={TITLES.aboutPurpose}>
        <p>
          이 앱의 카드와 풀이는 오락과 성찰을 위한 것이에요. 의료, 법률, 투자 판단을 대신하지
          않아요. 중요한 결정은 그 분야의 전문가와 상의해 주세요.
        </p>
      </Section>
      <Section title={TITLES.aboutStorage}>
        <p>로그인과 서버가 없어서 기록은 다른 기기나 다른 브라우저로 옮겨지지 않아요.</p>
        <Facts
          of={{
            '저장 방식': STORAGE_MODES[mode],
            '기록 수': `${readings.length.toLocaleString('ko')}개`,
            '저장 형식': `버전 ${SCHEMA_VERSION}`,
            '오프라인 사용': OFFLINE_STATES[pwaState],
            '앱 버전': version,
          }}
        />
      </Section>
      <Section title={TITLES.aboutInstall}>
        <InstallNotice />
      </Section>
      <Section title={TITLES.aboutPictures}>
        <Facts
          of={{
            작품: '라이더-웨이트-스미스 타로, 1909년 "Roses & Lilies" 판본',
            그림: 'Pamela Colman Smith',
            스캔: 'Saskia Jansen',
            제공: 'Wikimedia Commons',
            '이용 조건': '퍼블릭 도메인(PD-old-70-expired)',
          }}
        />
        <p>
          스캔 가장자리를 잘라 내고 크기와 파일 형식을 바꿨어요. 카드 뒷면은 이 앱을 위해 새로 그린
          그림이에요.
        </p>
        <a className="link" href="./ATTRIBUTION.txt" target="_blank">
          카드 78장의 원본 주소 보기
        </a>
      </Section>
      <Section title={TITLES.aboutFonts}>
        <p>
          제목은 Song Myung, 본문은 Gowun Dodum이에요. 두 글꼴 모두 SIL Open Font License 1.1에 따라
          필요한 글자만 남겨 쓰고 있어요.
        </p>
        <a className="link" href="./FONT-LICENSES.txt" target="_blank">
          글꼴 라이선스 전문 보기
        </a>
      </Section>
    </>
  );
}
