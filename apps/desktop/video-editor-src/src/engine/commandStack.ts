export interface HistoryEntry<T> {
  label: string;
  state: T;
  timestamp: number;
}

export class CommandStack<T> {
  private past: HistoryEntry<T>[] = [];
  private future: HistoryEntry<T>[] = [];
  private maxDepth: number;

  constructor(maxDepth = 100) {
    this.maxDepth = maxDepth;
  }

  push(label: string, previousState: T): void {
    this.past.push({
      label,
      state: structuredClone(previousState),
      timestamp: Date.now(),
    });
    if (this.past.length > this.maxDepth) {
      this.past.shift();
    }
    this.future = [];
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }

  canRedo(): boolean {
    return this.future.length > 0;
  }

  undo(currentState: T): { state: T; label: string } | null {
    const entry = this.past.pop();
    if (!entry) return null;
    this.future.push({
      label: entry.label,
      state: structuredClone(currentState),
      timestamp: Date.now(),
    });
    return { state: structuredClone(entry.state), label: entry.label };
  }

  redo(currentState: T): { state: T; label: string } | null {
    const entry = this.future.pop();
    if (!entry) return null;
    this.past.push({
      label: entry.label,
      state: structuredClone(currentState),
      timestamp: Date.now(),
    });
    return { state: structuredClone(entry.state), label: entry.label };
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }

  getUndoLabel(): string | null {
    return this.past.length > 0 ? this.past[this.past.length - 1].label : null;
  }

  getRedoLabel(): string | null {
    return this.future.length > 0 ? this.future[this.future.length - 1].label : null;
  }
}
