'use client';

import { useState } from 'react';
import { Icon, type IconName } from '@/components/icons';

export type QrDestinationType =
  'url' | 'email' | 'phone' | 'sms' | 'pdf' | 'app' | 'wifi' | 'text' | 'whatsapp' | 'vcard';

export interface QrDestinationFields {
  url: string;
  email: string;
  subject: string;
  message: string;
  phone: string;
  contactName: string;
  organization: string;
  ssid: string;
  wifiPassword: string;
  wifiSecurity: 'WPA' | 'WEP' | 'nopass';
  wifiHidden: boolean;
  text: string;
}

export const EMPTY_DESTINATION_FIELDS: QrDestinationFields = {
  url: '',
  email: '',
  subject: '',
  message: '',
  phone: '',
  contactName: '',
  organization: '',
  ssid: '',
  wifiPassword: '',
  wifiSecurity: 'WPA',
  wifiHidden: false,
  text: '',
};

interface DestinationOption {
  id: QrDestinationType;
  name: string;
  description: string;
  icon: IconName;
  smartEligible: boolean;
}

export const DESTINATION_OPTIONS: readonly DestinationOption[] = [
  {
    id: 'url',
    name: 'Sito web',
    description: 'Apre una pagina, un menu o una campagna.',
    icon: 'link',
    smartEligible: true,
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    description: 'Apri una chat con un messaggio già pronto.',
    icon: 'link',
    smartEligible: false,
  },
  {
    id: 'vcard',
    name: 'Biglietto da visita',
    description: 'Salva un contatto in rubrica (vCard).',
    icon: 'file',
    smartEligible: false,
  },
  {
    id: 'email',
    name: 'Email',
    description: 'Prepara un messaggio con destinatario e oggetto.',
    icon: 'mail',
    smartEligible: false,
  },
  {
    id: 'phone',
    name: 'Telefono',
    description: 'Avvia una chiamata dal dispositivo.',
    icon: 'phone',
    smartEligible: false,
  },
  {
    id: 'sms',
    name: 'SMS',
    description: 'Prepara un SMS con numero e testo.',
    icon: 'message',
    smartEligible: false,
  },
  {
    id: 'pdf',
    name: 'PDF online',
    description: 'Apre un PDF già pubblicato sul web.',
    icon: 'file',
    smartEligible: true,
  },
  {
    id: 'app',
    name: 'App e download',
    description: 'Apre un link universale o una pagina dello store.',
    icon: 'mobile',
    smartEligible: true,
  },
  {
    id: 'wifi',
    name: 'Rete Wi-Fi',
    description: 'Condivide rete, sicurezza e password.',
    icon: 'wifi',
    smartEligible: false,
  },
  {
    id: 'text',
    name: 'Testo',
    description: 'Mostra un testo breve senza aprire un sito.',
    icon: 'file',
    smartEligible: false,
  },
] as const;

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function normalizedPhone(value: string): string | null {
  const phone = value.replace(/[\s().-]/g, '');
  return /^\+?[0-9]{5,20}$/.test(phone) ? phone : null;
}

function escapeWifi(value: string): string {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll(';', '\\;')
    .replaceAll(',', '\\,')
    .replaceAll(':', '\\:');
}

export function buildQrPayload(
  type: QrDestinationType,
  fields: QrDestinationFields,
): string | null {
  switch (type) {
    case 'url':
    case 'pdf':
    case 'app':
      return isHttpUrl(fields.url) ? new URL(fields.url).toString() : null;
    case 'email': {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(fields.email)) return null;
      const query = new URLSearchParams();
      if (fields.subject.trim() !== '') query.set('subject', fields.subject.trim());
      if (fields.message.trim() !== '') query.set('body', fields.message.trim());
      const suffix = query.size === 0 ? '' : `?${query.toString()}`;
      return `mailto:${fields.email.trim()}${suffix}`;
    }
    case 'whatsapp': {
      const phone = normalizedPhone(fields.phone)?.replace(/^\+|^00/, '');
      if (!phone || !/^[1-9]\d{5,14}$/.test(phone)) return null;
      return (
        'https://wa.me/' +
        phone +
        (fields.message.trim() ? '?text=' + encodeURIComponent(fields.message.trim()) : '')
      );
    }
    case 'vcard': {
      const name = fields.contactName.trim();
      const escape = (value: string) =>
        value
          .trim()
          .replace(/([\\;,])/g, '\\$1')
          .replace(/\r\n?|\n/g, '\\n');
      const phone = normalizedPhone(fields.phone);
      if (
        !name ||
        (!fields.email && !phone) ||
        (fields.phone && !phone) ||
        (fields.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email))
      )
        return null;
      return (
        [
          'BEGIN:VCARD',
          'VERSION:3.0',
          'FN:' + escape(name),
          'N:' + escape(name) + ';;;;',
          fields.organization && 'ORG:' + escape(fields.organization),
          phone && 'TEL;TYPE=CELL:' + phone,
          fields.email && 'EMAIL:' + escape(fields.email),
          'END:VCARD',
        ]
          .filter(Boolean)
          .join('\r\n') + '\r\n'
      );
    }
    case 'phone': {
      const phone = normalizedPhone(fields.phone);
      return phone === null ? null : `tel:${phone}`;
    }
    case 'sms': {
      const phone = normalizedPhone(fields.phone);
      if (phone === null) return null;
      const suffix =
        fields.message.trim() === '' ? '' : `?body=${encodeURIComponent(fields.message.trim())}`;
      return `sms:${phone}${suffix}`;
    }
    case 'wifi': {
      if (fields.ssid.trim() === '') return null;
      if (fields.wifiSecurity !== 'nopass' && fields.wifiPassword === '') return null;
      return `WIFI:T:${fields.wifiSecurity};S:${escapeWifi(fields.ssid)};P:${escapeWifi(fields.wifiSecurity === 'nopass' ? '' : fields.wifiPassword)};H:${fields.wifiHidden ? 'true' : 'false'};;`;
    }
    case 'text':
      return fields.text.trim() === '' ? null : fields.text.trim().slice(0, 1200);
  }
}

export function QrDestinationControls({
  type,
  fields,
  smartMode,
  showPicker = true,
  onTypeChange,
  onFieldsChange,
}: {
  type: QrDestinationType;
  fields: QrDestinationFields;
  smartMode: boolean;
  showPicker?: boolean;
  onTypeChange: (type: QrDestinationType) => void;
  onFieldsChange: (fields: QrDestinationFields) => void;
}) {
  const [revealPassword, setRevealPassword] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const selected =
    DESTINATION_OPTIONS.find((option) => option.id === type) ?? DESTINATION_OPTIONS[0]!;
  const options = smartMode
    ? DESTINATION_OPTIONS.filter((option) => option.smartEligible)
    : DESTINATION_OPTIONS;
  const patch = (change: Partial<QrDestinationFields>) => onFieldsChange({ ...fields, ...change });

  return (
    <div className="destination-builder">
      {showPicker && (
        <div className="field">
          <button
            type="button"
            className="destination-picker-trigger"
            aria-label={`Tipo di destinazione: ${selected.name}`}
            aria-expanded={pickerOpen}
            onClick={() => setPickerOpen((open) => !open)}
          >
            <span className="destination-icon">
              <Icon name={selected.icon} size={19} />
            </span>
            <span>
              <strong>{selected.name}</strong>
            </span>
            <b aria-hidden="true">{pickerOpen ? '−' : '+'}</b>
          </button>
        </div>
      )}
      {pickerOpen && (
        <div
          className="destination-picker"
          role="listbox"
          aria-label="Scegli il tipo di destinazione"
        >
          {options.map((option) => (
            <button
              type="button"
              role="option"
              aria-selected={option.id === type}
              key={option.id}
              onClick={() => {
                setRevealPassword(false);
                onTypeChange(option.id);
                setPickerOpen(false);
              }}
            >
              <span className="destination-icon">
                <Icon name={option.icon} size={18} />
              </span>
              <span>
                <strong>{option.name}</strong>
                <small>{option.description}</small>
              </span>
            </button>
          ))}
        </div>
      )}

      {(type === 'url' || type === 'pdf' || type === 'app') && (
        <label className="field">
          <span>
            {type === 'url'
              ? 'URL di destinazione'
              : type === 'pdf'
                ? 'URL del PDF'
                : 'Link universale o store'}
          </span>
          <input
            type="url"
            name="destinationUrl"
            placeholder={
              type === 'url'
                ? 'https://esempio.it/menu'
                : type === 'pdf'
                  ? 'https://esempio.it/catalogo.pdf'
                  : 'https://apps.apple.com/app/...'
            }
            value={fields.url}
            onChange={(event) => patch({ url: event.target.value })}
            required
          />
        </label>
      )}
      {type === 'email' && (
        <div className="destination-field-stack">
          <label className="field">
            <span>Indirizzo email</span>
            <input
              type="email"
              value={fields.email}
              onChange={(event) => patch({ email: event.target.value })}
              placeholder="info@attivita.it"
              required
            />
          </label>
          <label className="field">
            <span>Oggetto (facoltativo)</span>
            <input
              type="text"
              value={fields.subject}
              onChange={(event) => patch({ subject: event.target.value })}
              maxLength={160}
            />
          </label>
          <label className="field">
            <span>Messaggio (facoltativo)</span>
            <textarea
              value={fields.message}
              onChange={(event) => patch({ message: event.target.value })}
              maxLength={800}
              rows={3}
            />
          </label>
        </div>
      )}
      {type === 'vcard' && (
        <div className="destination-field-stack">
          <label className="field">
            <span>Nome completo</span>
            <input
              type="text"
              required
              maxLength={100}
              value={fields.contactName}
              onChange={(e) => patch({ contactName: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Azienda (facoltativa)</span>
            <input
              type="text"
              maxLength={100}
              value={fields.organization}
              onChange={(e) => patch({ organization: e.target.value })}
            />
          </label>
          <p>Inserisci un telefono o un indirizzo email.</p>
          <label className="field">
            <span>Telefono</span>
            <input
              type="tel"
              value={fields.phone}
              onChange={(e) => patch({ phone: e.target.value })}
            />
          </label>
          <label className="field">
            <span>Email del contatto</span>
            <input
              type="email"
              maxLength={200}
              value={fields.email}
              onChange={(e) => patch({ email: e.target.value })}
            />
          </label>
        </div>
      )}
      {(type === 'phone' || type === 'sms' || type === 'whatsapp') && (
        <div className="destination-field-stack">
          <label className="field">
            <span>Numero di telefono</span>
            <input
              type="tel"
              value={fields.phone}
              onChange={(event) => patch({ phone: event.target.value })}
              placeholder="+39 02 1234567"
              required
            />
          </label>
          {type === 'whatsapp' && (
            <small>Includi il prefisso internazionale, per esempio +39.</small>
          )}
          {(type === 'sms' || type === 'whatsapp') && (
            <label className="field">
              <span>Messaggio (facoltativo)</span>
              <textarea
                value={fields.message}
                onChange={(event) => patch({ message: event.target.value })}
                maxLength={800}
                rows={3}
              />
            </label>
          )}
        </div>
      )}
      {type === 'wifi' && (
        <div className="destination-field-stack">
          <label className="field">
            <span>Nome della rete</span>
            <span className="wifi-input">
              <Icon name="wifi" />
              <input
                type="text"
                autoComplete="off"
                spellCheck={false}
                placeholder="Es. Casa Luna"
                value={fields.ssid}
                onChange={(event) => patch({ ssid: event.target.value })}
                maxLength={128}
                required
              />
            </span>
          </label>
          {fields.wifiSecurity !== 'nopass' && (
            <div className="wifi-password">
              <label className="field">
                <span>Password</span>
                <span className="wifi-input">
                  <Icon name="lock" />
                  <input
                    type={revealPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    spellCheck={false}
                    value={fields.wifiPassword}
                    onChange={(event) => patch({ wifiPassword: event.target.value })}
                    maxLength={128}
                    required
                  />
                </span>
              </label>
              <button
                type="button"
                aria-label={revealPassword ? 'Nascondi password' : 'Mostra password'}
                onClick={() => setRevealPassword(!revealPassword)}
              >
                <Icon name="eye" />
              </button>
            </div>
          )}
        </div>
      )}
      {type === 'text' && (
        <label className="field">
          <span>Testo</span>
          <textarea
            value={fields.text}
            onChange={(event) => patch({ text: event.target.value })}
            maxLength={1200}
            rows={5}
            placeholder="Scrivi il testo da mostrare dopo la scansione"
            required
          />
          <small>Il testo resta nel QR e non viene inviato o salvato da PuntaQui.</small>
        </label>
      )}
    </div>
  );
}

export function WifiOptions({
  fields,
  onFieldsChange,
}: {
  fields: QrDestinationFields;
  onFieldsChange: (fields: QrDestinationFields) => void;
}) {
  return (
    <div className="field-grid">
      <label className="field">
        <span>Sicurezza della rete</span>
        <select
          value={fields.wifiSecurity}
          onChange={(event) =>
            onFieldsChange({
              ...fields,
              wifiSecurity: event.target.value as QrDestinationFields['wifiSecurity'],
            })
          }
        >
          <option value="WPA">WPA/WPA2</option>
          <option value="WEP">WEP</option>
          <option value="nopass">Nessuna password</option>
        </select>
      </label>
      <label className="check-field">
        <input
          type="checkbox"
          checked={fields.wifiHidden}
          onChange={(event) => onFieldsChange({ ...fields, wifiHidden: event.target.checked })}
        />
        Rete nascosta
      </label>
    </div>
  );
}
