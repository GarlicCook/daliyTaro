import styles from './Card.module.css';

/** 카드 뒷면. 뜻이 없는 그림이라 이름이 없다. 버튼 안에 넣을 때는 버튼에 이름을 붙인다. */
export function CardBack() {
  return (
    <img
      className={styles.card}
      src={`${import.meta.env.BASE_URL}card-back.svg`}
      alt=""
      width={560}
      height={960}
    />
  );
}
