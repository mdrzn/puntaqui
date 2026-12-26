'use client';

import { useEffect, useState } from 'react';
import { createPortal, useFormStatus } from 'react-dom';

function Activity({ label, complete = false }: { label: string; complete?: boolean }) {
  // Avoid clipping the status inside a scrolling editor or an animated panel.
  return createPortal(
    <div className="activity" data-complete={complete} role="status" aria-atomic="true">
      <div className="activity-pill">
        {complete ? (
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path
              d="m3 10 5 5 9-10"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : (
          <i aria-hidden="true" />
        )}
        <span>{label}</span>
      </div>
      {complete && (
        <span className="scatter" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
      )}
    </div>,
    document.body,
  );
}

// Only show progress for an actual pending server action. Results and errors
// stay with the relevant form in the server response.
export function FormActivity({ label = 'Salvataggio…' }: { label?: string }) {
  const { pending } = useFormStatus();
  return pending ? <Activity label={label} /> : null;
}

export function useExportFeedback() {
  const [result, setResult] = useState<{ label: string } | null>(null);
  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => setResult(null), 1900);
    return () => window.clearTimeout(timer);
  }, [result]);
  return {
    complete: (label: string) => setResult({ label }),
    clear: () => setResult(null),
    feedback: result && <Activity label={result.label} complete />,
  };
}
