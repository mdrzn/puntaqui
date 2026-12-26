import { Temporal } from '@js-temporal/polyfill';
import type { EditorRule } from './schedule-editor';

interface WeeklyConfiguration {
  intervals: Array<{ day: number; start: string; end: string }>;
}

interface DateRangeConfiguration {
  startsAt: string;
  endsAt: string;
}

export function toEditorRules(
  rules: Array<{ destinationId: string; type: string; configuration: unknown }>,
  timezone: string,
): EditorRule[] {
  const editorRules: EditorRule[] = [];
  for (const rule of rules) {
    if (rule.type === 'weekly') {
      const configuration = rule.configuration as WeeklyConfiguration;
      const byWindow = new Map<string, number[]>();
      for (const interval of configuration.intervals) {
        const key = `${interval.start}|${interval.end}`;
        byWindow.set(key, [...(byWindow.get(key) ?? []), interval.day]);
      }
      for (const [window, days] of byWindow) {
        const [start = '', end = ''] = window.split('|');
        editorRules.push({
          type: 'weekly',
          destinationId: rule.destinationId,
          days: days.sort((a, b) => a - b),
          start,
          end,
          startsAtLocal: '',
          endsAtLocal: '',
        });
      }
    } else if (rule.type === 'date_range') {
      const configuration = rule.configuration as DateRangeConfiguration;
      const toLocal = (iso: string) =>
        Temporal.Instant.from(new Date(iso).toISOString())
          .toZonedDateTimeISO(timezone)
          .toPlainDateTime()
          .toString({ smallestUnit: 'minute' });
      editorRules.push({
        type: 'date_range',
        destinationId: rule.destinationId,
        days: [],
        start: '',
        end: '',
        startsAtLocal: toLocal(configuration.startsAt),
        endsAtLocal: toLocal(configuration.endsAt),
      });
    }
  }
  return editorRules;
}
