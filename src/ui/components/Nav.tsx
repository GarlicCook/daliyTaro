import { Link, useLocation } from 'wouter';
import styles from './Nav.module.css';

const MENU = [
  { href: '/', label: '오늘' },
  { href: '/spread', label: '세 장' },
  { href: '/history', label: '기록' },
  { href: '/cards', label: '도감' },
];

export function Nav() {
  const [location] = useLocation();
  const currentOf = (href: string) => {
    if (location === href) return 'page';
    return location.startsWith(`${href}/`) ? 'true' : undefined;
  };
  return (
    <nav className={styles.nav} aria-label="주 메뉴">
      <ul className={styles.menu}>
        {MENU.map(({ href, label }) => (
          <li key={href}>
            <Link href={href} className={styles.link} aria-current={currentOf(href)}>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
