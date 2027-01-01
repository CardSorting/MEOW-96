// [LAYER: UI]
import { useEffect } from "react";
import { getStripeConnectStatus } from "@/api/billing";
import type { ConnectStatusResponse } from "@/types/billing";

interface UseConnectAutoSyncOptions {
  enabled: boolean;
  connected: boolean;
  payoutsEnabled: boolean;
  onSyncingChange: (syncing: boolean) => void;
  onStatusUpdate: (status: ConnectStatusResponse) => void;
  onActivated: () => void;
}

/**
 * Performs bounded background status checks right after a merchant returns from
 * Stripe Express (?connect=return) so fast async KYC transitions appear without
 * manual refreshing.
 */
export function useConnectReturnAutoSync({
  enabled,
  connected,
  payoutsEnabled,
  onSyncingChange,
  onStatusUpdate,
  onActivated,
}: UseConnectAutoSyncOptions): void {
  useEffect(() => {
    if (!enabled || !connected || payoutsEnabled) {
      onSyncingChange(false);
      return;
    }
    let cancelled = false;
    onSyncingChange(true);
    const delays = [3500, 7500];
    const timers: number[] = [];
    delays.forEach((delayMs, idx) => {
      const id = window.setTimeout(async () => {
        if (cancelled) return;
        try {
          const latest = await getStripeConnectStatus(true);
          if (cancelled) return;
          onStatusUpdate(latest);
          if (latest.charges_enabled && latest.payouts_enabled) {
            onSyncingChange(false);
            onActivated();
            return;
          }
        } catch {
          // Non-fatal; user still has manual Refresh Status.
        }
        if (!cancelled && idx === delays.length - 1) {
          onSyncingChange(false);
        }
      }, delayMs);
      timers.push(id);
    });
    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [enabled, connected, payoutsEnabled, onSyncingChange, onStatusUpdate, onActivated]);
}
