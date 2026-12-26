import { schema, type Database } from '@puntaqui/db';
import type { ScanEvent } from '@puntaqui/analytics';

export interface EventSinkOptions {
  /** Flush cadence; the timer is unref'd so it never keeps the process alive. */
  flushIntervalMs?: number;
  /** Flush immediately once this many events are queued. */
  maxBatch?: number;
  /** Hard queue cap: beyond it new events are dropped, never buffered. */
  maxQueue?: number;
  onError?: (error: unknown) => void;
}

/**
 * Bounded in-memory batch writer for scan events. Correct redirects matter
 * more than perfect analytics: any failure drops events and moves on, and a
 * hard process crash may lose a few seconds of data by design.
 */
export class PgEventSink {
  private queue: ScanEvent[] = [];
  private timer: NodeJS.Timeout | null = null;
  private flushing: Promise<void> | null = null;
  private readonly maxBatch: number;
  private readonly maxQueue: number;
  private readonly onError: (error: unknown) => void;

  readonly stats = { recorded: 0, written: 0, dropped: 0 };

  constructor(
    private readonly db: Database,
    options: EventSinkOptions = {},
  ) {
    this.maxBatch = options.maxBatch ?? 50;
    this.maxQueue = options.maxQueue ?? 1000;
    this.onError = options.onError ?? (() => {});
    const interval = options.flushIntervalMs ?? 1000;
    this.timer = setInterval(() => void this.flush(), interval);
    this.timer.unref();
  }

  /** Synchronous and non-blocking: the redirect path never waits on this. */
  record(event: ScanEvent): void {
    if (this.queue.length >= this.maxQueue) {
      this.stats.dropped += 1;
      return;
    }
    this.stats.recorded += 1;
    this.queue.push(event);
    if (this.queue.length >= this.maxBatch) {
      void this.flush();
    }
  }

  /** Never rejects: failed batches are logged and dropped. */
  async flush(): Promise<void> {
    if (this.flushing !== null) {
      return this.flushing;
    }
    const batch = this.queue.splice(0, this.queue.length);
    if (batch.length === 0) {
      return;
    }
    this.flushing = this.db
      .insert(schema.scanEvents)
      .values(
        batch.map((event) => ({
          smartLinkId: event.smartLinkId,
          configRevision: event.configRevision,
          destinationId: event.destinationId,
          destinationVersionId: event.destinationVersionId,
          routingRuleId: event.routingRuleId,
          occurredAt: new Date(event.occurredAt),
          countryCode: event.countryCode,
          deviceFamily: event.deviceFamily,
          osFamily: event.osFamily,
          browserFamily: event.browserFamily,
          referrerHostname: event.referrerHostname,
          visitorHash: event.visitorHash,
          source: event.source,
          isBot: event.isBot,
        })),
      )
      .then(() => {
        this.stats.written += batch.length;
      })
      .catch((error: unknown) => {
        this.stats.dropped += batch.length;
        this.onError(error);
      })
      .finally(() => {
        this.flushing = null;
      });
    return this.flushing;
  }

  async close(): Promise<void> {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    await this.flush();
  }
}
