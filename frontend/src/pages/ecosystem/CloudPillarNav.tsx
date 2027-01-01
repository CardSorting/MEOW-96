// [LAYER: UI]
// Nested Sub-Navigation for the MEOW96.com Managed Cloud Pillar.

import { Link, useLocation } from "react-router-dom";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";

const CLOUD_PILLAR_LINKS = [
  { to: ROUTES.cloud, label: "Managed Cloud" },
  { to: ROUTES.cloudAgencies, label: "For Agencies" },
  { to: ROUTES.cloudVip, label: "Enterprise VIP" },
  { to: ROUTES.cloudStudio, label: "Local Studio & Sync" },
  { to: ROUTES.pricing, label: "Pricing" },
  { to: ROUTES.migrate, label: "Migrate" },
] as const;

export function CloudPillarNav() {
  const { pathname } = useLocation();
  return (
    <nav
      aria-label="Managed Cloud sections"
      className="mb-6 flex flex-wrap items-center gap-1.5 rounded-2xl border border-primary/30 bg-card p-2"
    >
      <span className="px-2.5 font-mono text-[10px] font-bold uppercase tracking-wider text-primary">
        MANAGED CLOUD
      </span>
      {CLOUD_PILLAR_LINKS.map((item) => {
        const active = pathname === item.to;
        return (
          <Link
            key={item.to}
            to={item.to}
            className={cn(
              "rounded-xl px-3 py-1.5 text-xs font-bold transition-colors",
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
