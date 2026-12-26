'use client';
import { useState } from 'react';
import { moments, demoUrl } from '@/lib/restaurant';
import { QrTicket } from './qr-ticket';

export function MenuDemo({ svg }: { svg: string }) {
  const [index, setIndex] = useState(0);
  const moment = moments[index]!;
  const label = moment[2].replace('Menu ', '');
  return (
    <QrTicket
      label={
        <a key={index} id="example" href={'/esempio/ristorante/' + moment[1]}>
          {label.charAt(0).toUpperCase() + label.slice(1)} ↗
        </a>
      }
      controls={
        <div className="simulator" role="group" aria-label="Simula una scansione">
          {moments.map(([time], i) => (
            <button type="button" key={time} aria-pressed={i === index} onClick={() => setIndex(i)}>
              {time}
            </button>
          ))}
        </div>
      }
    >
      <a
        href={demoUrl}
        aria-label="Apri il menu all’ora attuale"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
    </QrTicket>
  );
}
