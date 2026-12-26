'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/icons';

export function CopyLink({ url }: { url: string }) {
  const [status, setStatus] = useState<'ready' | 'copied' | 'select'>('ready');
  useEffect(() => {
    if (status === 'ready') return;
    const timeout = setTimeout(() => setStatus('ready'), 2400);
    return () => clearTimeout(timeout);
  }, [status]);
  return (
    <div className="short-address">
      <span>{url.slice('https://'.length)}</span>
      <button
        type="button"
        aria-label="Copia link"
        title="Copia link"
        onClick={async (event) => {
          const text = event.currentTarget.previousElementSibling;
          try {
            await navigator.clipboard.writeText(url);
            setStatus('copied');
          } catch {
            if (text) window.getSelection()?.selectAllChildren(text);
            setStatus('select');
          }
        }}
      >
        <Icon name={status === 'copied' ? 'check' : 'copy'} size={17} />
      </button>
      <span role="status">
        {status === 'copied' ? 'Copiato' : status === 'select' ? 'Copia il testo selezionato' : ''}
      </span>
    </div>
  );
}

export function WorkspaceDialog({
  title,
  action,
  icon,
  children,
}: {
  title: string;
  action: string;
  icon: 'copy' | 'clock';
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  return (
    <>
      <button
        type="button"
        className={icon === 'clock' ? 'route-change' : 'btn btn-ghost'}
        aria-haspopup="dialog"
        onClick={() => ref.current?.showModal()}
      >
        <Icon name={icon} size={17} />
        {action}
      </button>
      <dialog
        className="workspace-dialog"
        ref={ref}
        aria-labelledby={id}
        onClick={(e) => {
          if (e.target === e.currentTarget) ref.current?.close();
        }}
        onSubmit={() => ref.current?.close()}
      >
        <div>
          <header>
            <h2 id={id}>{title}</h2>
            <button
              className="dialog-close"
              type="button"
              aria-label="Chiudi"
              onClick={() => ref.current?.close()}
            >
              <Icon name="close" />
            </button>
          </header>
          {children}
        </div>
      </dialog>
    </>
  );
}

// Refresh the overview at a scheduled change, including after a sleeping tab resumes.
export function RefreshAt({ when }: { when: string }) {
  const router = useRouter();
  useEffect(() => {
    let timer: number;
    function schedule() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const delay = Date.parse(when) - Date.now() + 1000;
      if (delay <= 0) {
        router.refresh();
        return;
      }
      timer = window.setTimeout(schedule, Math.min(delay, 2_000_000_000));
    }
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [router, when]);
  return null;
}
