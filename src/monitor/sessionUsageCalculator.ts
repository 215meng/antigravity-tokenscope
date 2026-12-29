import { PersistedSessionState, SessionSnapshot, SessionTotals, TokenBreakdown } from '../types';

export class SessionUsageCalculator {
  calculate(previous: PersistedSessionState | undefined, next: SessionTotals, capturedAt: number): SessionSnapshot {
    if (!previous) {
      // First snapshot: delta is 0, no previous state to compare against
      return createSnapshot(next, capturedAt, {
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        reasoningTokens: 0,
        totalTokens: 0,
      });
    }

    const latest = previous.latest;
    const inputTokens = diffOrReset(latest.inputTokens, next.inputTokens);
    const outputTokens = diffOrReset(latest.outputTokens, next.outputTokens);
    const cacheReadTokens = diffOrReset(latest.cacheReadTokens, next.cacheReadTokens);
    const cacheWriteTokens = diffOrReset(latest.cacheWriteTokens, next.cacheWriteTokens);
    const reasoningTokens = diffOrReset(latest.reasoningTokens, next.reasoningTokens);
    const diffTotal = diffOrReset(latest.totalTokens, next.totalTokens);
    const subTotal = inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens + reasoningTokens;
    return createSnapshot(next, capturedAt, {
      inputTokens,
      outputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      reasoningTokens,
      totalTokens: Math.max(diffTotal, subTotal)
    });
  }
}

function createSnapshot(next: SessionTotals, capturedAt: number, delta: TokenBreakdown): SessionSnapshot {
  return {
    capturedAt,
    mode: next.mode,
    inputTokens: delta.inputTokens,
    outputTokens: delta.outputTokens,
    cacheReadTokens: delta.cacheReadTokens,
    cacheWriteTokens: delta.cacheWriteTokens,
    reasoningTokens: delta.reasoningTokens,
    totalTokens: delta.totalTokens
  };
}

function safeSubtract(current: number, previous: number): number {
  if (!Number.isFinite(current)) return 0;
  if (!Number.isFinite(previous)) return current;
  const delta = current - previous;
  if (!Number.isFinite(delta)) return 0;
  return delta;
}

function diffOrReset(previous: number, next: number): number {
  if (next < previous) {
    // 카운터 리셋으로 간주 — 이전 누적 보존, delta는 0
    return 0;
  }
  return safeSubtract(next, previous);
}
