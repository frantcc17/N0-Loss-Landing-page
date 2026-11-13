// Client-side metric events, sent in batches to POST /events (SPEC.md, "Métricas").
// The server drops them if the user did not consent; it also records the events of
// the operations it performs itself (deposits, payroll...), so those are not sent here.

import type { Api } from './api.js';

const MAX_BATCH = 50;

export class EventQueue {
  private queue: { event: string; props?: Record<string, unknown> }[] = [];

  constructor(private readonly api: Api) {}

  track(event: string, props?: Record<string, unknown>): void {
    this.queue.push(props ? { event, props } : { event });
    if (this.queue.length >= MAX_BATCH) void this.flush();
  }

  async flush(): Promise<void> {
    while (this.queue.length > 0) {
      const batch = this.queue.splice(0, MAX_BATCH);
      try {
        await this.api.events(batch);
      } catch {
        // Metrics must never break the demo; a lost batch is acceptable.
        return;
      }
    }
  }
}
