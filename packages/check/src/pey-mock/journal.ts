export function journal<T extends object>() {
  const items: T[] = [];
  const listeners = new Set<(item?: T) => void>();
  let closed = false;
  return {
    append(item: T): void {
      items.push(item);
      for (const listener of listeners) listener(item);
    },
    all: () => items.map((item) => ({ ...item })),
    wait(matches: (item: T) => boolean, after: number): Promise<T> {
      if (closed) return Promise.reject(new Error("Mock is closed"));
      const existing = items.slice(after).find(matches);
      if (existing) return Promise.resolve({ ...existing });
      return new Promise((resolve, reject) => {
        const listener = (item?: T) => {
          if (item && !matches(item)) return;
          listeners.delete(listener);
          if (item) resolve({ ...item });
          else reject(new Error("Mock closed before the event was observed"));
        };
        listeners.add(listener);
      });
    },
    close(): void {
      closed = true;
      for (const listener of listeners) listener();
    },
  };
}
