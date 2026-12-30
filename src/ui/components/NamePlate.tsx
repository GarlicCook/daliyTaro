import { titleOf, type TitleSource } from '../titles.ts';
import styles from './NamePlate.module.css';

interface NamePlateProps {
  of: TitleSource;
  /** 뽑은 카드의 방향. 주지 않으면 이름만 보여 준다. */
  reversed?: boolean;
}

/** 카드 그림 아래에 붙는 이름판. 역방향을 그림의 회전만으로 알리지 않도록 방향을 글자로 적는다. */
export function NamePlate({ of, reversed }: NamePlateProps) {
  return (
    <p className={styles.plate}>
      <span className={styles.name}>{titleOf(of)}</span>
      {reversed !== undefined && (
        <span className={styles.orientation}>{reversed ? '역방향' : '정방향'}</span>
      )}
    </p>
  );
}
