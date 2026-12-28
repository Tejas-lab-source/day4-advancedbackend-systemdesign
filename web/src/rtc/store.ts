/** A tiny observable value. React reads it with useSyncExternalStore. */
export class Store<State> {
  private listeners = new Set<() => void>();
  private state: State;

  constructor(initial: State) {
    this.state = initial;
  }

  getState = (): State => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  protected update(change: Partial<State>): void {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }
}

export interface LogEvent {
  id: number;
  time: string;
  text: string;
  tone: 'info' | 'good' | 'bad';
}

let nextId = 0;
/** Newest first, and only a few: this list is on screen during the recording. */
export function addEvent(events: LogEvent[], text: string, tone: LogEvent['tone'] = 'info'): LogEvent[] {
  const time = new Date().toTimeString().slice(0, 8);
  return [{ id: nextId++, time, text, tone }, ...events].slice(0, 8);
}
