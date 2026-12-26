import { resolveSmartLink } from '@puntaqui/rules';
import type { CompiledSmartLinkConfig } from '@puntaqui/contracts';

export interface LiveState {
  kind: 'redirect' | 'unavailable' | 'unknown';
  activeLabel: string | null;
  activeUrl: string | null;
  reasonLabel: string;
  next: Array<{ at: string; whenLabel: string; destinationLabel: string }>;
}

const REASON_LABELS: Record<string, string> = {
  manual_override: 'Override manuale attivo',
  date_range_rule: 'Periodo speciale attivo',
  weekly_rule: 'Programmazione settimanale',
  default: 'Destinazione predefinita',
  fallback_default: 'Ripiego sulla predefinita (regola saltata)',
  not_published: 'Non ancora pubblicato',
  paused: 'In pausa',
  archived: 'Archiviato',
  safety_blocked: 'Bloccato per sicurezza',
  billing_blocked: 'Servizio non disponibile',
  no_eligible_destination: 'Nessuna destinazione idonea',
};

export function formatInstant(iso: string, timezone: string): string {
  const date = new Date(iso);
  const now = new Date();
  const dayFormat = new Intl.DateTimeFormat('it-IT', { timeZone: timezone, dateStyle: 'short' });
  const timeFormat = new Intl.DateTimeFormat('it-IT', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
  });
  const weekdayFormat = new Intl.DateTimeFormat('it-IT', {
    timeZone: timezone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const time = timeFormat.format(date);
  if (dayFormat.format(date) === dayFormat.format(now)) {
    return `oggi alle ${time}`;
  }
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  if (dayFormat.format(date) === dayFormat.format(tomorrow)) {
    return `domani alle ${time}`;
  }
  return `${weekdayFormat.format(date)} alle ${time}`;
}

export function computeLiveState(
  config: CompiledSmartLinkConfig | null,
  timezone: string,
): LiveState {
  if (config === null) {
    return {
      kind: 'unknown',
      activeLabel: null,
      activeUrl: null,
      reasonLabel: 'Configurazione non ancora compilata',
      next: [],
    };
  }
  const result = resolveSmartLink(config, new Date().toISOString());
  const next = result.nextTransitions.map((transition) => ({
    at: transition.at,
    whenLabel: formatInstant(transition.at, timezone),
    destinationLabel:
      transition.destinationId !== null
        ? (config.destinations[transition.destinationId]?.label ?? 'Destinazione')
        : 'Non disponibile',
  }));
  if (result.outcome === 'redirect') {
    return {
      kind: 'redirect',
      activeLabel: config.destinations[result.destinationId]?.label ?? 'Destinazione',
      activeUrl: result.url,
      reasonLabel: REASON_LABELS[result.reason] ?? result.reason,
      next,
    };
  }
  return {
    kind: 'unavailable',
    activeLabel: null,
    activeUrl: null,
    reasonLabel: REASON_LABELS[result.reason] ?? result.reason,
    next,
  };
}
