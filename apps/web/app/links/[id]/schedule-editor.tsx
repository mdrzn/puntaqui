'use client';
import { FormActivity } from '@/components/action-feedback';

import { Temporal } from '@js-temporal/polyfill';
import type { CompiledSmartLinkConfig, RoutingRule } from '@puntaqui/contracts';
import { resolveSmartLink, validateRules } from '@puntaqui/rules';
import { useState } from 'react';
import { saveScheduleAction } from '@/app/actions';

export interface EditorRule {
  type: 'weekly' | 'date_range';
  destinationId: string;
  days: number[];
  start: string;
  end: string;
  startsAtLocal: string;
  endsAtLocal: string;
}

interface Props {
  smartLinkId: string;
  timezone: string;
  destinations: Array<{ id: string; label: string }>;
  config: CompiledSmartLinkConfig | null;
  today: string;
  initialRules: EditorRule[];
}

const DAY_NAMES = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

function emptyWeekly(destinationId: string): EditorRule {
  return {
    type: 'weekly',
    destinationId,
    days: [1, 2, 3, 4, 5, 6, 7],
    start: '11:00',
    end: '15:00',
    startsAtLocal: '',
    endsAtLocal: '',
  };
}

function emptyDateRange(destinationId: string): EditorRule {
  return {
    type: 'date_range',
    destinationId,
    days: [],
    start: '',
    end: '',
    startsAtLocal: '',
    endsAtLocal: '',
  };
}

function ruleSummary(rule: EditorRule): string {
  if (rule.type === 'date_range') {
    return rule.startsAtLocal && rule.endsAtLocal
      ? `${rule.startsAtLocal.replace('T', ' ')} - ${rule.endsAtLocal.replace('T', ' ')}`
      : 'Periodo da configurare';
  }
  const days =
    rule.days.length === 7 ? 'Ogni giorno' : rule.days.map((day) => DAY_NAMES[day - 1]).join(', ');
  return `${days} · ${rule.start || '--:--'}-${rule.end || '--:--'}`;
}

export function ScheduleEditor({
  smartLinkId,
  timezone,
  destinations,
  config,
  today,
  initialRules,
}: Props) {
  const [rules, setRules] = useState<EditorRule[]>(initialRules);
  const [selectedIndex, setSelectedIndex] = useState(initialRules.length > 0 ? 0 : -1);
  const [date, setDate] = useState(today);
  const [testerMinutes, setTesterMinutes] = useState(12 * 60);
  const fallbackDestination = destinations[0]?.id ?? '';
  const selectedRule = selectedIndex >= 0 ? rules[selectedIndex] : undefined;

  const update = (patch: Partial<EditorRule>) => {
    if (selectedIndex < 0) return;
    setRules((current) =>
      current.map((rule, index) => (index === selectedIndex ? { ...rule, ...patch } : rule)),
    );
  };

  const toggleDay = (day: number) => {
    if (selectedIndex < 0) return;
    setRules((current) =>
      current.map((rule, index) => {
        if (index !== selectedIndex) return rule;
        const days = rule.days.includes(day)
          ? rule.days.filter((value) => value !== day)
          : [...rule.days, day].sort((a, b) => a - b);
        return { ...rule, days };
      }),
    );
  };

  const addRule = (type: EditorRule['type']) => {
    const next =
      type === 'weekly' ? emptyWeekly(fallbackDestination) : emptyDateRange(fallbackDestination);
    setSelectedIndex(rules.length);
    setRules((current) => [...current, next]);
  };

  const removeSelected = () => {
    if (selectedIndex < 0) return;
    setRules((current) => current.filter((_, index) => index !== selectedIndex));
    setSelectedIndex((current) => (rules.length <= 1 ? -1 : Math.max(0, current - 1)));
  };

  const payload = JSON.stringify(
    rules.map((rule) =>
      rule.type === 'weekly'
        ? {
            type: 'weekly',
            destinationId: rule.destinationId,
            days: rule.days,
            start: rule.start,
            end: rule.end,
          }
        : {
            type: 'date_range',
            destinationId: rule.destinationId,
            startsAtLocal: rule.startsAtLocal,
            endsAtLocal: rule.endsAtLocal,
          },
    ),
  );

  const testerTime =
    String(Math.floor(testerMinutes / 60)).padStart(2, '0') +
    ':' +
    String(testerMinutes % 60).padStart(2, '0');
  const ruleLabels = rules.map((rule) => ({
    destination:
      destinations.find((item) => item.id === rule.destinationId)?.label ?? 'Destinazione',
    hours: ruleSummary(rule),
  }));
  const result = simulate(config, rules, date + 'T' + testerTime);
  return (
    <form action={saveScheduleAction} className="schedule-editor-workspace">
      <FormActivity label="Salvo gli orari…" />
      <input type="hidden" name="smartLinkId" value={smartLinkId} />
      <input type="hidden" name="returnSection" value="programmazione" />
      <input type="hidden" name="timezone" value={timezone} />
      <input type="hidden" name="rules" value={payload} />

      <aside className="schedule-rule-list" aria-label="Regole">
        {ruleLabels.length > 0 && (
          <label className="field schedule-rule-picker">
            <span>Regola da modificare</span>
            <select
              value={selectedIndex}
              onChange={(event) => setSelectedIndex(Number(event.target.value))}
            >
              {ruleLabels.map(({ destination, hours }, index) => (
                <option key={index} value={index}>
                  {destination} · {hours}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="schedule-rule-items">
          {ruleLabels.map(({ destination, hours }, index) => {
            return (
              <button
                type="button"
                key={index}
                aria-pressed={selectedIndex === index}
                onClick={() => setSelectedIndex(index)}
              >
                <strong>{destination}</strong>
                <small>{hours}</small>
              </button>
            );
          })}
          {rules.length === 0 && (
            <p className="schedule-empty">
              Nessuna regola. Il link usa sempre la destinazione predefinita.
            </p>
          )}
        </div>
        <div className="schedule-add-actions">
          <button type="button" className="btn btn-ghost" onClick={() => addRule('weekly')}>
            + Fascia settimanale
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => addRule('date_range')}>
            + Periodo speciale
          </button>
        </div>
      </aside>

      <div className="schedule-edit-pane">
        {selectedRule === undefined ? (
          <div className="schedule-no-selection">
            <strong>Crea una regola</strong>
            <p>Scegli una fascia settimanale o un periodo con date precise.</p>
          </div>
        ) : (
          <section key={selectedIndex} className="schedule-rule-editor">
            <div className="card-heading">
              <div>
                <h3>
                  {selectedRule.type === 'weekly' ? 'Fascia settimanale' : 'Periodo speciale'}
                </h3>
              </div>
              <button type="button" className="btn btn-ghost" onClick={removeSelected}>
                Rimuovi
              </button>
            </div>
            <label className="field schedule-destination-field">
              <span>Destinazione</span>
              <select
                value={selectedRule.destinationId}
                onChange={(event) => update({ destinationId: event.target.value })}
              >
                {destinations.map((destination) => (
                  <option key={destination.id} value={destination.id}>
                    {destination.label}
                  </option>
                ))}
              </select>
            </label>
            {selectedRule.type === 'weekly' ? (
              <>
                <div className="schedule-time-grid">
                  <label className="field">
                    <span>Dalle</span>
                    <input
                      type="time"
                      value={selectedRule.start}
                      onChange={(event) => update({ start: event.target.value })}
                      required
                    />
                  </label>
                  <label className="field">
                    <span>Alle (esclusa)</span>
                    <input
                      type="time"
                      value={selectedRule.end}
                      onChange={(event) => update({ end: event.target.value })}
                      required
                    />
                  </label>
                </div>
                <div>
                  <span className="field-label">Giorni</span>
                  <div className="days-row" role="group" aria-label="Giorni della settimana">
                    {DAY_NAMES.map((name, dayIndex) => {
                      const day = dayIndex + 1;
                      return (
                        <button
                          key={day}
                          type="button"
                          className="day-toggle"
                          aria-pressed={selectedRule.days.includes(day)}
                          onClick={() => toggleDay(day)}
                        >
                          {name}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {selectedRule.end !== '' && selectedRule.end <= selectedRule.start && (
                  <p className="hint">
                    La fascia termina il giorno successivo alle {selectedRule.end}.
                  </p>
                )}
              </>
            ) : (
              <div className="schedule-time-grid">
                <label className="field">
                  <span>Da</span>
                  <input
                    type="datetime-local"
                    value={selectedRule.startsAtLocal}
                    onChange={(event) => update({ startsAtLocal: event.target.value })}
                    required
                  />
                </label>
                <label className="field">
                  <span>A (esclusa)</span>
                  <input
                    type="datetime-local"
                    value={selectedRule.endsAtLocal}
                    onChange={(event) => update({ endsAtLocal: event.target.value })}
                    required
                  />
                </label>
              </div>
            )}
          </section>
        )}

        <div className="schedule-save-bar">
          <span role="status">
            {JSON.stringify(initialRules) === JSON.stringify(rules)
              ? 'Nessuna modifica'
              : 'Modifiche da salvare'}
          </span>
          <button type="submit" className="btn btn-accent">
            Salva programmazione
          </button>
        </div>
        <details className="schedule-tester">
          <summary>Prova la programmazione</summary>
          <div className="field-grid">
            <label className="field">
              Data da provare
              <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
            </label>
            <label className="field">
              Ora da provare
              <input
                type="time"
                value={testerTime}
                onChange={(e) => {
                  if (Number.isFinite(e.target.valueAsNumber))
                    setTesterMinutes(e.target.valueAsNumber / 60000);
                }}
              />
            </label>
          </div>
          <div className="schedule-tester-result" aria-live="polite">
            <strong>{result.label}</strong>
            <small>{result.reason}</small>
            <small>
              La prova include le modifiche in corso e le verifiche di sicurezza attuali.
            </small>
          </div>
        </details>
      </div>
    </form>
  );
}

function simulate(config: CompiledSmartLinkConfig | null, rules: EditorRule[], local: string) {
  if (!config) return { label: 'Salva la bozza per provare le regole.', reason: '' };
  try {
    const instant = (value: string) =>
      Temporal.PlainDateTime.from(value)
        .toZonedDateTime(config.timezone, { disambiguation: 'reject' })
        .toInstant()
        .toString();
    const when = instant(local);
    const compiled: RoutingRule[] = rules.map((rule, index) => {
      const common = { id: String(index), destinationId: rule.destinationId };
      if (rule.type === 'weekly') {
        if (!rule.start || !rule.end || !rule.days.length || rule.start === rule.end) throw Error();
        return {
          ...common,
          type: 'weekly',
          priority: 10,
          intervals: rule.days.map((day) => ({ day, start: rule.start, end: rule.end })),
        };
      }
      const startsAt = instant(rule.startsAtLocal),
        endsAt = instant(rule.endsAtLocal);
      if (Date.parse(endsAt) <= Date.parse(startsAt)) throw Error();
      return { ...common, type: 'date_range', priority: 5, startsAt, endsAt };
    });
    const preview: CompiledSmartLinkConfig = {
      ...config,
      status: 'published',
      rules: compiled,
      destinations: {},
    };
    for (const [id, dest] of Object.entries(config.destinations)) {
      const current = dest.safetyExpiresAt && Date.parse(dest.safetyExpiresAt) > Date.now();
      preview.destinations[id] = {
        ...dest,
        safetyExpiresAt: current ? '9999-12-31T23:59:59Z' : null,
      };
    }
    if (!validateRules(preview).valid)
      return { label: 'Regole sovrapposte', reason: 'Modifica le fasce prima del salvataggio.' };
    const match = resolveSmartLink(preview, when, { maxTransitions: 0 });
    if (match.outcome !== 'redirect')
      return {
        label: 'Nessuna destinazione disponibile',
        reason: 'Controlla lo stato delle destinazioni e le verifiche di sicurezza.',
      };
    const labels = {
      default: 'Destinazione predefinita',
      manual_override: 'Modifica manuale attiva',
      weekly_rule: 'Fascia settimanale',
      date_range_rule: 'Periodo speciale',
      fallback_default: 'Regola saltata, uso della destinazione predefinita',
    };
    return {
      label: config.destinations[match.destinationId]?.label,
      reason: labels[match.reason] + ' · ' + match.url,
    };
  } catch {
    return {
      label: 'Controlla data, ora e regole',
      reason: 'Completa le fasce e scegli un orario valido nel fuso del link.',
    };
  }
}
