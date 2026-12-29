import { Injectable } from "@nestjs/common";

type Listener = (value: unknown) => void;

@Injectable()
export class PubSub {
  private readonly channels = new Map<string, Set<Listener>>();

  publish(channel: string, value: unknown): void {
    const listeners = this.channels.get(channel);
    if (!listeners) {
      return;
    }
    for (const listener of listeners) {
      listener(value);
    }
  }

  asyncIterator(channel: string): AsyncIterator<unknown> {
    const queue: unknown[] = [];
    let resolveNext: ((result: IteratorResult<unknown>) => void) | undefined;

    const listener: Listener = (value) => {
      if (resolveNext) {
        resolveNext({ value, done: false });
        resolveNext = undefined;
        return;
      }
      queue.push(value);
    };

    const listeners = this.channels.get(channel) ?? new Set<Listener>();
    listeners.add(listener);
    this.channels.set(channel, listeners);

    return {
      next: () => {
        const queued = queue.shift();
        if (queued !== undefined) {
          return Promise.resolve({ value: queued, done: false });
        }
        return new Promise<IteratorResult<unknown>>((resolve) => {
          resolveNext = resolve;
        });
      },
      return: () => {
        listeners.delete(listener);
        return Promise.resolve({ value: undefined, done: true });
      },
    };
  }
}
