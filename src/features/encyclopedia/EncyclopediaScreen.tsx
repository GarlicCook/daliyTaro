import type { MouseEvent } from 'react';
import { Link } from 'wouter';
import { CARDS } from '../../domain/cards.ts';
import { Card } from '../../ui/components/Card.tsx';
import { NamePlate } from '../../ui/components/NamePlate.tsx';
import { SectionTitle, Title } from '../../ui/components/Title.tsx';
import { TITLES } from '../../ui/titles.ts';
import styles from './EncyclopediaScreen.module.css';

const SECTIONS = (['major', 'wands', 'cups', 'swords', 'pentacles'] as const).map((id) => ({
  id,
  title: TITLES[id],
  cards: CARDS.filter(({ suit }) => (suit ?? 'major') === id),
}));

/** 주소의 #은 화면을 정하는 데 쓰므로 구역으로는 주소를 바꾸지 않고 옮긴다. */
function jumpTo(sectionId: string, event: MouseEvent) {
  event.preventDefault();
  const heading = document.getElementById(sectionId)!;
  heading.scrollIntoView();
  heading.focus({ preventScroll: true });
}

/** 카드 78장의 목록. 풀이 파일은 쓰지 않는다. */
export function EncyclopediaScreen() {
  return (
    <>
      <Title of={TITLES.cards} />
      <p className={styles.guide}>카드를 누르면 정방향과 역방향의 뜻을 볼 수 있어요.</p>
      <nav className={styles.jumps} aria-label="구역 바로 가기">
        <ul>
          {SECTIONS.map(({ id, title }) => (
            <li key={id}>
              <Link href="/cards" onClick={(event) => jumpTo(id, event)}>
                {title}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className={`${styles.sections} wide`}>
        {SECTIONS.map(({ id, title, cards }) => (
          <section key={id} aria-labelledby={id}>
            <SectionTitle of={title} id={id} />
            <ul className={styles.cards}>
              {cards.map((card) => (
                <li key={card.id}>
                  <Link href={`/cards/${card.id}`}>
                    <Card card={card} loading="lazy" />
                    {/* 그림의 이름과 같으므로 화면 낭독기가 두 번 읽지 않게 한다. */}
                    <div aria-hidden="true">
                      <NamePlate of={card} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
