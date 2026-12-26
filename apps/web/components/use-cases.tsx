import Link from 'next/link';
import { Icon } from './icons';
import styles from './use-cases.module.css';

const cases = [
  ['/links/new?modello=ristorante', 'Ristoranti e caffè', 'Cambia menu in base all’ora'],
  ['/qr-code-pdf', 'Prodotti e confezioni', 'Collega le istruzioni in PDF'],
  ['/links/new?modello=evento', 'Eventi e fiere', 'Dai biglietti al programma'],
] as const;

export function UseCases() {
  return (
    <nav className={styles.cases} aria-label="Casi d’uso" id="casi">
      {cases.map(([url, title, action]) => (
        <Link key={url} href={url}>
          <span className={styles.art} aria-hidden="true" />
          <span>
            <strong>{title}</strong>
            {action}
          </span>
          <Icon name="arrow" size={24} />
        </Link>
      ))}
    </nav>
  );
}
