export type AlertObservation = {
  complete: boolean;
  currentPrice: number | null;
  fresh: boolean;
  productId: number;
};

export type AlertState = {
  armed: boolean;
  crossingVersion: number;
  targetPrice: number;
};

export type AlertDecision =
  | { kind: "stale"; nextArmed: boolean; nextVersion: number }
  | { kind: "observe"; nextArmed: boolean; nextVersion: number }
  | { kind: "rearm"; nextArmed: true; nextVersion: number }
  | { kind: "trigger"; nextArmed: false; nextVersion: number };

export const PUSH_RETRY_DELAYS_MS = [5 * 60_000, 30 * 60_000, 6 * 60 * 60_000] as const;
export const MAX_PUSH_DELIVERY_ATTEMPTS = 3;

/** Return the backoff for the already-incremented delivery attempt number. */
export function pushRetryDelayMs(attempts: number) {
  const normalized = Number.isFinite(attempts) ? Math.max(1, Math.floor(attempts)) : 1;
  return PUSH_RETRY_DELAYS_MS[Math.min(normalized - 1, PUSH_RETRY_DELAYS_MS.length - 1)];
}

export type DeliveryFailureDecision = {
  action: "expire" | "retry" | "fail";
  attempts: number;
  delayMs: number;
  lastError: string;
  nextAttemptAt: Date | null;
  status: number | null;
};

export function classifyDeliveryFailure(
  error: unknown,
  currentAttempts: number,
  now: Date,
): DeliveryFailureDecision {
  const status =
    error && typeof error === "object" && "statusCode" in error && typeof (error as { statusCode: unknown }).statusCode === "number"
      ? (error as { statusCode: number }).statusCode
      : null;

  if (status === 404 || status === 410) {
    return {
      action: "expire",
      attempts: currentAttempts,
      delayMs: 0,
      lastError: `HTTP ${status}`,
      nextAttemptAt: null,
      status,
    };
  }

  const attempts = Math.max(1, Math.floor(currentAttempts));
  const isRetryable =
    status === 408 || status === 425 || status === 429 || (status !== null && status >= 500 && status <= 599);

  if (isRetryable && attempts < MAX_PUSH_DELIVERY_ATTEMPTS) {
    const delayMs = pushRetryDelayMs(attempts);
    return {
      action: "retry",
      attempts,
      delayMs,
      lastError: status ? `HTTP ${status}` : "error de entrega",
      nextAttemptAt: new Date(now.getTime() + delayMs),
      status,
    };
  }

  return {
    action: "fail",
    attempts,
    delayMs: 0,
    lastError: status ? `HTTP ${status}` : "error de entrega",
    nextAttemptAt: null,
    status,
  };
}

/**
 * Decide whether a fresh catalog observation should trigger or re-arm an alert.
 * A partial refresh can trigger on a confirmed low price, but it can never
 * re-arm an alert because a failed page might still contain a cheaper offer.
 */
export function evaluateAlert(state: AlertState, observation: AlertObservation): AlertDecision {
  if (!observation.fresh) {
    return { kind: "stale", nextArmed: state.armed, nextVersion: state.crossingVersion };
  }

  if (observation.currentPrice === null) {
    return { kind: "observe", nextArmed: state.armed, nextVersion: state.crossingVersion };
  }

  if (observation.currentPrice <= state.targetPrice && state.armed) {
    return { kind: "trigger", nextArmed: false, nextVersion: state.crossingVersion + 1 };
  }

  if (observation.currentPrice > state.targetPrice && observation.complete && !state.armed) {
    return { kind: "rearm", nextArmed: true, nextVersion: state.crossingVersion };
  }

  return { kind: "observe", nextArmed: state.armed, nextVersion: state.crossingVersion };
}

export function shouldBundleNotifications(count: number) {
  return count > 3;
}

export function notificationTopic(alertId: number, crossingVersion: number) {
  return `a${alertId}v${crossingVersion}`.slice(0, 32);
}
