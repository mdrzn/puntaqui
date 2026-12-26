import { entitlementsFor } from '@puntaqui/billing';
import Link from 'next/link';
import { Icon } from './icons';
import styles from './free-limits.module.css';

export function FreeLimits({ details = false }: { details?: boolean }) {
  const limits = entitlementsFor('gratis');
  return (
    <section className={styles.limits} id="gratuito">
      <div>
        <h2>
          {details ? (
            'Limiti per account'
          ) : (
            <>
              PuntaQui è <em>100% gratis.</em>
            </>
          )}
        </h2>
        {details ? (
          <p>I link archiviati non contano nel limite. Le scansioni non hanno una quota mensile.</p>
        ) : (
          <>
            <p>Logo, orari e statistiche sono inclusi.</p>
            <Link href="/gratuito">
              Funzioni e limiti <Icon name="arrow" size={17} />
            </Link>
          </>
        )}
      </div>
      <dl>
        <div>
          <dt>Link per account</dt>
          <dd>{limits.maxManagedLinks}</dd>
        </div>
        <div>
          <dt>Destinazioni per link</dt>
          <dd>{limits.maxDestinationsPerLink}</dd>
        </div>
        <div>
          <dt>Giorni di statistiche</dt>
          <dd>{limits.analyticsMaxDays}</dd>
        </div>
      </dl>
    </section>
  );
}
