// [LAYER: UI]
import { ArrowLeft, Coins, History, RefreshCw, Send, Wand2 } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { ROUTES } from "@/lib/routes";
import type { NowPaymentsStatusResponse } from "@/types/billing";

interface NowPaymentsSubNavProps {
  title: string;
  description: string;
  status: NowPaymentsStatusResponse | null;
  busyKey: string | null;
  onRefresh: () => void;
}

export function NowPaymentsSubNav({
  title,
  description,
  status,
  busyKey,
  onRefresh,
}: NowPaymentsSubNavProps) {
  const { pathname } = useLocation();
  const isLinked = Boolean(status?.wallet_linked);

  const tabs = [
    { to: "/console/billing/crypto", label: "Overview", icon: Coins, exact: true },
    { to: "/console/billing/crypto/setup", label: "Setup Wizard", icon: Wand2, exact: false },
    { to: "/console/billing/crypto/withdraw", label: "Withdrawals", icon: Send, exact: false },
    { to: "/console/billing/crypto/history", label: "Payout History", icon: History, exact: false },
  ];

  return (
    <div className="w-full space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Link
          to={ROUTES.consoleBillingSection("payouts")}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Billing & Payouts
        </Link>
      </div>

      <PageHeader
        title={title}
        description={description}
        badge={
          <div className="flex items-center gap-2">
            {status?.sandbox && <Badge tone="warning">Sandbox</Badge>}
            <Badge tone={isLinked ? "success" : "neutral"}>
              {isLinked
                ? status?.wallet_verified
                  ? "Verified Wallet"
                  : "Wallet Linked"
                : "Not Linked"}
            </Badge>
          </div>
        }
        actions={
          <Button
            size="sm"
            variant="outline"
            onClick={onRefresh}
            disabled={busyKey !== null}
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${busyKey === "refresh" ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        }
      />

      <nav
        aria-label="Crypto payouts navigation"
        className="flex flex-wrap items-center gap-1.5 border-b border-border pb-3"
      >
        {tabs.map((tab) => {
          const active = tab.exact
            ? pathname === tab.to
            : pathname.startsWith(tab.to);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.to}
              to={tab.to}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
