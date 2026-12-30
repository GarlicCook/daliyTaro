import { useId } from 'react';
import styles from './RadioBar.module.css';

interface RadioBarProps<T extends string> {
  /** 무엇을 고르는지. 화면 낭독기가 읽는다. */
  label: string;
  /** 값마다 보여 줄 글. 이 순서로 놓는다. */
  options: readonly (readonly [value: T, text: string])[];
  value: T;
  onChange: (value: T) => void;
  /** 놓는 자리와 바깥 테두리는 부르는 화면이 정한다. */
  className?: string;
}

/** 하나만 고르는 가로 띠 */
export function RadioBar<T extends string>({
  label,
  options,
  value,
  onChange,
  className = '',
}: RadioBarProps<T>) {
  const name = useId();
  return (
    <div className={`${styles.bar} ${className}`} role="radiogroup" aria-label={label}>
      {options.map(([option, text]) => (
        <label key={option}>
          <input
            type="radio"
            name={name}
            checked={option === value}
            onChange={() => onChange(option)}
          />
          {text}
        </label>
      ))}
    </div>
  );
}
