// [LAYER: UI]
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ROUTES } from "@/lib/routes";
import type { ConnectEligibilityAssessment } from "@/types/galx";

const PILLAR_LABELS: Record<string, string> = {
  sanctions_jurisdiction: "Sanctions & Geo",
  prohibited_business: "Stripe Verticals",
  identity_hygiene: "Account & Email",
  storefront_catalog: "Catalog & Policy",
  behavioral_telemetry: "Abuse Telemetry",
  financial_dispute_history: "Radar & Disputes",
  sybil_network_contagion: "Sybil Network",
};

interface ConnectEligibilityCardProps {
  eligibility: ConnectEligibilityAssessment | null;
  scanning: boolean;
  onRunScan: () => void;
}

export function ConnectEligibilityCard({
  eligibility,
  scanning,
  onRunScan,
}: ConnectEligibilityCardProps) {
  if (!eligibility) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background-lighter px-4 py-3 text-xs">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <p className="font-semibold text-foreground">
              Pre-Connect Stripe Radar Eligibility Shield
            </p>
            <p className="text-muted-foreground">
              Checks sanctions, Stripe restricted verticals, catalog compliance, and Radar risk before connecting your bank.
            </p>
          </div>
        </div>
        <Button type="button" size="sm" variant="outline" loading={scanning} onClick={onRunScan}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Run Eligibility Check
        </Button>
      </div>
    );
  }

  const isBlocked = eligibility.decision === "block";
  const isReview = eligibility.decision === "manual_review";
  const isMonitored = eligibility.decision === "allow_monitored";

  const borderTone = isBlocked
    ? "border-red-400/60 bg-red-50/70 dark:border-red-900/60 dark:bg-red-950/30"
    : isReview
      ? "border-amber-400/60 bg-amber-50/70 dark:border-amber-800/60 dark:bg-amber-950/30"
      : isMonitored
        ? "border-primary/35 bg-primary/5"
        : "border-emerald-500/35 bg-emerald-500/5";

  const badgeTone = isBlocked
    ? "destructive"
    : isReview
      ? "warning"
      : isMonitored
        ? "primary"
        : "success";

  const badgeLabel = eligibility.radar_signals.quarantined
    ? "Radar Quarantined"
    : isBlocked
      ? "Blocked Pre-Connect"
      : isReview
        ? "Underwriting Review Required"
        : isMonitored
          ? "Eligible (Monitored)"
          : "Pre-Screen Passed";

  const ShieldIcon = isBlocked ? ShieldOff : isReview ? ShieldAlert : ShieldCheck;

  return (
    <div
      role={isBlocked || isReview ? "alert" : "status"}
      className={`space-y-3 rounded-xl border p-4 text-xs ${borderTone}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <ShieldIcon
            className={`mt-0.5 h-4 w-4 shrink-0 ${
              isBlocked
                ? "text-destructive"
                : isReview
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-emerald-600 dark:text-emerald-400"
            }`}
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-foreground">
                Stripe Radar Pre-Screen &amp; Eligibility Shield
              </span>
              <Badge tone={badgeTone}>{badgeLabel}</Badge>
              <span className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                Risk {eligibility.risk_score}/100
              </span>
              {eligibility.override_applied && (
                <Badge tone="primary">Underwriter Override Active</Badge>
              )}
            </div>
            <p className="text-muted-foreground">
              {isBlocked
                ? "Your workspace did not pass pre-Connect Stripe Radar screening. Stripe Connect onboarding is paused to protect platform processing."
                : isReview
                  ? "One or more restricted signals require GALX Trust & Safety underwriting review before connecting Stripe."
                  : "All 7 pre-Connect risk pillars cleared for Stripe Express onboarding."}
            </p>
          </div>
        </div>
        <Button type="button" size="sm" variant="outline" loading={scanning} onClick={onRunScan}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Re-Scan
        </Button>
      </div>

      {/* 7-Pillar Telemetry Strip */}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7">
        {Object.entries(PILLAR_LABELS).map(([key, label]) => {
          const val = eligibility.pillar_scores[key] ?? 0;
          const pillarClass =
            val >= 70
              ? "border-red-400/50 bg-red-500/10 text-red-700 dark:text-red-300"
              : val >= 25
                ? "border-amber-400/50 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                : "border-border bg-card text-muted-foreground";
          return (
            <div
              key={key}
              className={`rounded-lg border px-2 py-1.5 text-[11px] ${pillarClass}`}
            >
              <div className="truncate font-medium">{label}</div>
              <div className="mt-0.5 flex items-center justify-between font-mono font-semibold">
                <span>{val === 0 ? "Clear" : `${val} pts`}</span>
                {val === 0 ? (
                  <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Explainable Findings & Remediation */}
      {eligibility.findings.length > 0 && (
        <div className="space-y-1.5 rounded-lg border border-border bg-card/90 p-3">
          <div className="font-semibold text-foreground">
            Detected Risk Signals ({eligibility.findings.length})
          </div>
          <ul className="space-y-2">
            {eligibility.findings.slice(0, 6).map((f) => (
              <li key={f.code} className="space-y-0.5 border-l-2 border-border pl-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    tone={
                      f.hard_block || f.severity === "critical"
                        ? "destructive"
                        : f.severity === "high"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    {f.hard_block ? "Hard Block" : f.severity}
                  </Badge>
                  <span className="font-medium text-foreground">{f.summary}</span>
                </div>
                <p className="text-[11px] text-muted-foreground">{f.remediation}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {eligibility.alternative_payout_suggested && !eligibility.can_onboard && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-card px-3 py-2">
          <span className="text-[11px] text-muted-foreground">
            This storefront category or jurisdiction is eligible for{" "}
            <strong className="text-foreground">NOWPayments Crypto Payouts</strong> instead of Stripe Connect.
          </span>
          <Link to={ROUTES.consoleBillingCryptoSetup}>
            <Button type="button" size="sm" variant="outline">
              <Coins className="h-3.5 w-3.5" aria-hidden="true" />
              Set Up Crypto Payouts
            </Button>
          </Link>
        </div>
      )}
    </div>
  );
}
