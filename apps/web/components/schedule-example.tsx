'use client';
import { useState } from 'react';
import { Icon } from './icons';
import styles from './schedule-example.module.css';

const event = [
  {
    when: 'Fino al 13 giugno',
    name: 'Biglietti',
    title: 'Ingresso al festival',
    rows: [
      ['14 giugno', 'Teatro Verdi'],
      ['Posto unico', '€ 18'],
    ],
    icon: 'event',
  },
  {
    when: '14 giugno',
    name: 'Programma',
    title: 'Sul palco oggi',
    rows: [
      ['18:00', 'Apertura porte'],
      ['19:00', 'Concerto in cortile'],
    ],
    icon: 'clock',
  },
  {
    when: 'Dal 15 giugno',
    name: 'Materiali',
    title: 'Rivivi il festival',
    rows: [
      ['Foto', 'Album della serata'],
      ['Video', 'Concerto integrale'],
    ],
    icon: 'file',
  },
] as const;
const restaurant = [
  {
    when: '11:00 – 15:00',
    name: 'Pranzo',
    title: 'Menu del giorno',
    rows: [
      ['Primo', 'Pasta al pesto'],
      ['Secondo', 'Baccalà e patate'],
    ],
    icon: 'restaurant',
  },
  {
    when: '18:00 – 23:30',
    name: 'Cena',
    title: 'Menu della sera',
    rows: [
      ['Antipasto', 'Fiori di zucca'],
      ['Primo', 'Risotto ai porcini'],
    ],
    icon: 'restaurant',
  },
  {
    when: 'Altri orari',
    name: 'Prenotazioni',
    title: 'Prenota un tavolo',
    rows: [
      ['Pranzo', '12:00 o 13:30'],
      ['Cena', '19:30 o 21:00'],
    ],
    icon: 'calendar',
  },
] as const;

export function ScheduleExample({ food = false }: { food?: boolean }) {
  const phases = food ? restaurant : event;
  const [current, select] = useState(0);
  const selected = phases[current] ?? phases[0];
  return (
    <div className={styles.demo}>
      <div
        className={styles.choices}
        role="group"
        aria-label={food ? 'Prova un orario' : 'Prova una data'}
      >
        {phases.map(({ when, name, icon }, i) => (
          <button key={name} type="button" aria-pressed={i === current} onClick={() => select(i)}>
            <span>
              <Icon name={icon} size={22} />
            </span>
            <strong>{name}</strong>
            <small>{when}</small>
            <Icon name="arrow" size={20} />
          </button>
        ))}
      </div>
      <div className={styles.preview} aria-live="polite" aria-atomic="true">
        <div key={selected.name} className={styles.ticket}>
          <div>
            <Icon name={food ? 'restaurant' : 'event'} size={21} />
            {food ? 'Osteria del Porto' : 'Festival in cortile'}
          </div>
          <strong>{selected.title}</strong>
          <dl>
            {selected.rows.map(([label, info]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{info}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}
