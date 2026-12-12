/**
 * Saving an edit as it is made (import review U6, U7): the newest version waits a moment for the next
 * change, then is saved; a version made while one is saving is saved after it. `flush` saves what is
 * waiting now and says whether everything is saved, for leaving a step. Kept identical in the web and
 * the app (`lib/import/autosave-queue.ts`).
 */
export type AutosaveState = 'saved' | 'saving' | 'failed';

export class AutosaveQueue<T> {
  private waiting: { value: T } | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;

  constructor(
    private save: (value: T) => Promise<void>,
    private readonly onState: (state: AutosaveState, error: unknown) => void,
    private readonly delayMs = 700,
  ) {}

  /** Saves with this from now on: a screen hands over its newest function each time it draws. */
  saveWith(save: (value: T) => Promise<void>): void {
    this.save = save;
  }

  /** True while something is waiting or being saved. */
  get dirty(): boolean {
    return this.waiting !== null || this.running !== null;
  }

  push(value: T): void {
    this.waiting = { value };
    this.onState('saving', null);
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.delayMs);
  }

  /** Saves what is waiting. True when nothing is left unsaved. */
  async flush(): Promise<boolean> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.running) await this.running;
    if (!this.waiting) return true;
    const next = this.waiting;
    this.waiting = null;
    let ok = false;
    this.running = this.save(next.value).then(
      () => {
        ok = true;
      },
      (error: unknown) => {
        // Kept, so the next change or Continue tries it again, unless a newer version is waiting.
        this.waiting ??= next;
        this.onState('failed', error);
      },
    );
    await this.running;
    this.running = null;
    if (!ok) return false;
    if (this.waiting) return this.flush();
    this.onState('saved', null);
    return true;
  }
}
