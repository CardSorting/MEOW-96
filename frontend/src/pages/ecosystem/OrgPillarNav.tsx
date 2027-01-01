// [LAYER: UI]
// Nested Sub-Navigation for the MEOW96.org Sovereign Open-Source Pillar.

import { Link, useLocation } from "react-router-dom";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";

const ORG_PILLAR_LINKS = [
  { to: ROUTES.openSource, label: "Self-Host Overview" },
  { to: ROUTES.openSourceHosting, label: "VPS & Docker" },
  { to: ROUTES.openSourceDevelopers, label: "API & CLI" },
  { to: ROUTES.openSourceCommunity, label: "Open-Source Commons" },
  { to: ROUTES.extend, label: "Apps & Extensions" },
  { to: ROUTES.extendBlueprints, label: "Starter Blueprints" },
  { to: ROUTES.showcase, label: "Showcase" },
] as const;

export function OrgPillarNav() {
  const { pathname } = useLocation();
  return (
    <nav
      aria-label="Self-Hosting & Open Source sections"
      className="mb-6 flex flex-wrap items-center gap-1.5 rounded-2xl border border-border bg-card p-2"
    >
      <span className="px-2.5 font-mono text-[10px] font-bold uppercase tracking-wider text-primary">
        SELF-HOST &amp; OPEN SOURCE
      </span>
      {ORG_PILLAR_LINKS.map((item) => {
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
