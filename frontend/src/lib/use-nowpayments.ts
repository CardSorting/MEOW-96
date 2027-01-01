// [LAYER: UI]
import { useCallback, useEffect, useState } from "react";
import {
  getNowPaymentsStatus,
  linkNowPaymentsWallet,
  requestNowPaymentsPayout,
  unlinkNowPaymentsWallet,
} from "@/api/billing";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import type { NowPaymentsStatusResponse } from "@/types/billing";

export const PAYOUT_CURRENCY_OPTIONS = [
  {
    value: "usdcbase",
    label: "USDC (Base)",
    network: "Base (L2)",
    hint: "0x... EVM address · Fast & ultra-low gas",
    prefix: "0x",
  },
  {
    value: "usdttrc20",
    label: "USDT (TRC-20)",
    network: "TRON",
    hint: "T... TRON address · Widely supported",
    prefix: "T",
  },
  {
    value: "usdtsol",
    label: "USDT (Solana)",
    network: "Solana",
    hint: "Solana address · Sub-second settlement",
    prefix: "",
  },
  {
    value: "usdcsol",
    label: "USDC (Solana)",
    network: "Solana",
    hint: "Solana address · Sub-second settlement",
    prefix: "",
  },
  {
    value: "usdtmatic",
    label: "USDT (Polygon)",
    network: "Polygon",
    hint: "0x... EVM address · Low network fees",
    prefix: "0x",
  },
  {
    value: "btc",
    label: "Bitcoin (BTC)",
    network: "Bitcoin",
    hint: "bc1... / 1... / 3... · Higher network fee",
    prefix: "bc1",
  },
  {
    value: "eth",
    label: "Ethereum (ETH)",
    network: "Ethereum",
    hint: "0x... EVM address · L1 gas fees apply",
    prefix: "0x",
  },
  {
    value: "sol",
    label: "Solana (SOL)",
    network: "Solana",
    hint: "Solana address · Fast native payout",
    prefix: "",
  },
] as const;

export function useNowPayments() {
  const { toast } = useToast();
  const { formatMoney } = useI18n();
  const [status, setStatus] = useState<NowPaymentsStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getNowPaymentsStatus();
      setStatus(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load NOWPayments status");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = useCallback(async () => {
    setBusyKey("refresh");
    try {
      const res = await getNowPaymentsStatus();
      setStatus(res);
    } catch (err) {
      toast({
        kind: "error",
        title: err instanceof Error ? err.message : "Failed to refresh NOWPayments status",
      });
    } finally {
      setBusyKey(null);
    }
  }, [toast]);

  const linkWallet = useCallback(
    async (walletAddress: string, payoutCurrency: string) => {
      setBusyKey("link");
      try {
        const res = await linkNowPaymentsWallet({
          wallet_address: walletAddress.trim(),
          payout_currency: payoutCurrency.trim(),
          payouts_enabled: true,
        });
        setStatus(res);
        toast({ kind: "success", title: "Crypto payout wallet linked & saved" });
        return res;
      } catch (err) {
        toast({
          kind: "error",
          title: err instanceof Error ? err.message : "Failed to link crypto wallet",
        });
        throw err;
      } finally {
        setBusyKey(null);
      }
    },
    [toast],
  );

  const unlinkWallet = useCallback(async () => {
    setBusyKey("unlink");
    try {
      const res = await unlinkNowPaymentsWallet();
      setStatus(res);
      toast({ kind: "info", title: "Crypto payout wallet unlinked" });
      return res;
    } catch (err) {
      toast({
        kind: "error",
        title: err instanceof Error ? err.message : "Failed to unlink crypto wallet",
      });
      throw err;
    } finally {
      setBusyKey(null);
    }
  }, [toast]);

  const requestPayout = useCallback(
    async (amountCents?: number) => {
      setBusyKey("payout");
      try {
        const res = await requestNowPaymentsPayout(amountCents);
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                available_payout_cents: res.available_payout_cents,
                pending_payout_cents: res.pending_payout_cents,
                recent_payouts: [res.payout, ...prev.recent_payouts].slice(0, 50),
              }
            : prev,
        );
        toast({
          kind: "success",
          title: `Payout of ${formatMoney(res.payout.amount_cents, "USD")} initiated`,
        });
        return res;
      } catch (err) {
        toast({
          kind: "error",
          title: err instanceof Error ? err.message : "Failed to request crypto payout",
        });
        throw err;
      } finally {
        setBusyKey(null);
      }
    },
    [formatMoney, toast],
  );

  return {
    status,
    loading,
    busyKey,
    error,
    refresh,
    linkWallet,
    unlinkWallet,
    requestPayout,
    formatMoney,
  };
}
