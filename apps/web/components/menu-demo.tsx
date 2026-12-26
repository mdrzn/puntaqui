'use client';
import { useState } from 'react';
import { moments, demoUrl } from '@/lib/restaurant';
export function MenuDemo({ svg }: { svg: string }) {
  const [index, setIndex] = useState(1);
  const moment = moments[index]!;
  return (
    <div className="v2-qr-card">
      <a className="scan" href={demoUrl}>
        <span dangerouslySetInnerHTML={{ __html: svg }} />
        <span>pqui.it/aperitivo ↗</span>
      </a>
      <span>Inquadra o tocca il QR per vedere cosa apre ora.</span>
      <div className="simulator">
        <strong>Simula una scansione</strong>
        <div role="group" aria-label="Simula una scansione">
          {moments.map(([time], i) => (
            <button type="button" key={time} aria-pressed={i === index} onClick={() => setIndex(i)}>
              {time}
            </button>
          ))}
        </div>
        <div aria-live="polite">
          <a id="example" href={'/esempio/ristorante/' + moment[1]}>
            Apri la demo · {moment[2]} ↗
          </a>
        </div>
      </div>
    </div>
  );
}
