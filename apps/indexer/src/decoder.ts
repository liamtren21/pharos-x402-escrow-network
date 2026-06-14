import type { ChainEvent } from "./types.js";

export function eventId(event: ChainEvent): string {
  return `${event.transactionHash}:${event.logIndex}`;
}

export function canonicalizeEvents(events: readonly ChainEvent[]): ChainEvent[] {
  const unique = new Map<string, ChainEvent>();
  const transactionIndexFor = (event: ChainEvent): number => {
    if (!Number.isInteger(event.transactionIndex) || event.transactionIndex < 0) {
      throw new Error(
        `transactionIndex is required to canonicalize event ${eventId(event)} at block ${event.blockNumber.toString()}`,
      );
    }
    return event.transactionIndex;
  };
  for (const event of events) unique.set(eventId(event), event);
  return [...unique.values()].sort((left, right) => {
    if (left.blockNumber !== right.blockNumber) {
      return left.blockNumber < right.blockNumber ? -1 : 1;
    }
    const leftTransactionIndex = transactionIndexFor(left);
    const rightTransactionIndex = transactionIndexFor(right);
    if (leftTransactionIndex !== rightTransactionIndex) {
      return leftTransactionIndex - rightTransactionIndex;
    }
    return left.logIndex - right.logIndex;
  });
}
