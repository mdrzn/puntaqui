'use client';

import { useId, useState } from 'react';

export function PasswordField({
  name,
  label,
  current = false,
  hint,
}: {
  name: string;
  label: string;
  current?: boolean;
  hint?: string;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className="field password-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-wrap">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          name={name}
          autoComplete={current ? 'current-password' : 'new-password'}
          required
          {...(!current ? { minLength: 12, maxLength: 128 } : {})}
          {...(hint ? { 'aria-describedby': id + '-hint' } : {})}
        />
        <button type="button" aria-controls={id} onClick={() => setVisible(!visible)}>
          <span className="visually-hidden">
            {visible ? 'Nascondi' : 'Mostra'}{' '}
            {name === 'password' ? label.toLowerCase() : 'conferma password'}
          </span>
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M2 12q4-7 10-7t10 7q-4 7-10 7T2 12Z" />
            <circle cx="12" cy="12" r="3" />
            {visible && <path d="M3 3l18 18" />}
          </svg>
        </button>
      </div>
      {hint && <small id={id + '-hint'}>{hint}</small>}
    </div>
  );
}
