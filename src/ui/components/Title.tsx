import { type ReactNode, useEffect } from 'react';
import { APP_NAME } from '../../config.ts';
import { titleOf, type TitleSource, type TitleText } from '../titles.ts';
import styles from './Title.module.css';

/** 화면마다 하나인 h1. 창 제목도 바꾸고, 화면을 옮기면 초점을 받는다(useNavigationFocus). */
export function Title({ of }: { of: TitleSource }) {
  const text = titleOf(of);
  useEffect(() => {
    document.title = `${text} - ${APP_NAME}`;
  }, [text]);
  return (
    <h1 className={styles.title} tabIndex={-1}>
      {text}
    </h1>
  );
}

/** 화면 안 구역의 h2. id를 주면 바로 가기로 와서 초점을 받을 수 있다. */
export function SectionTitle({ of, id }: { of: TitleSource; id?: string }) {
  return (
    <h2 className={styles.section} id={id} tabIndex={id ? -1 : undefined}>
      {titleOf(of)}
    </h2>
  );
}

interface PassageProps {
  level: 'h2' | 'h3';
  title: TitleText;
  children: ReactNode;
}

/** 제목이 붙은 글 한 토막 */
export function Passage({ level: Heading, title, children }: PassageProps) {
  return (
    <section>
      <Heading className={styles.section}>{title}</Heading>
      <p>{children}</p>
    </section>
  );
}
