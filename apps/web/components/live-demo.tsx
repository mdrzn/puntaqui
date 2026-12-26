'use client';

import Link from 'next/link';
import { useState } from 'react';
import { moments } from '@/lib/restaurant';
export function LiveDemo({ qrSvg }: { qrSvg: string }) {
  const [index, setIndex] = useState(1);
  const moment = moments[index]!;
  return (
    <div className="demo" id="demo">
      <div className="demo-qr">
        <div dangerouslySetInnerHTML={{ __html: qrSvg }} />
        <p className="hint">Scansiona per provare l’ora attuale</p>
      </div>
      <div>
        <div key={index} className="demo-clock num">
          {moment[0]}
        </div>
        <div className="demo-timeline" role="group" aria-label="Prova gli orari">
          {moments.map(([time], i) => (
            <button
              key={time}
              type="button"
              className="demo-step"
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
            >
              {time}
            </button>
          ))}
        </div>
        <p aria-live="polite">
          <Link className="case-action" href={'/esempio/ristorante/' + moment[1]}>
            Apri la demo · {moment[2]} →
          </Link>
        </p>
      </div>
    </div>
  );
}
