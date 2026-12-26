import Image from 'next/image';
import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';
import styles from './qr-ticket.module.css';

export function QrTicket({
  children,
  label,
  badge = 'arrow',
  controls,
  pending = false,
}: {
  children: ReactNode;
  label: ReactNode;
  badge?: IconName;
  controls?: ReactNode;
  pending?: boolean;
}) {
  return (
    <div className={styles.scene}>
      <div className={styles.stage}>
        <div className={styles.ticket}>
          <div className={styles.code} data-pending={pending}>
            {children}
          </div>
          <div className={styles.label} aria-live="polite">
            {label}
          </div>
          <span className={styles.badge}>
            <Icon name={badge} />
          </span>
          <Image
            className={styles.mascot}
            src="/brand/miele.webp"
            alt=""
            width={560}
            height={448}
            unoptimized
            loading="eager"
          />
        </div>
        {controls}
      </div>
    </div>
  );
}
