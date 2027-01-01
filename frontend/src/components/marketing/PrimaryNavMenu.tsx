// [LAYER: UI]
// Shared Product-First Primary Navigation Menus (Desktop dropdowns + Mobile grouped drawer)
// for MEOW96 — clearly communicating Hosting, Storefronts, Solutions, Developers & Pricing
// without ambiguous .org/.com domain splits.

import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowLeftRight,
  BookOpen,
  Briefcase,
  ChevronDown,
  Cloud,
  Code2,
  Compass,
  Crown,
  Download,
  FlaskConical,
  HeartHandshake,
  Laptop,
  Layers,
  Palette,
  Puzzle,
  Scale,
  Server,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";

interface NavDropdownItem {
  to: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

interface NavDropdownGroup {
  id: string;
  label: string;
  items: readonly NavDropdownItem[];
}

function isNavGroupActive(group: NavDropdownGroup, pathname: string): boolean {
  return group.items.some((item) => {
    if (pathname === item.to) return true;
    // Avoid matching parent hubs (/cloud, /open-source) when a sibling group owns nested sub-routes
    if (item.to === ROUTES.cloud || item.to === ROUTES.openSource) return false;
    return pathname.startsWith(`${item.to}/`);
  });
}

const PRIMARY_NAV_GROUPS: readonly NavDropdownGroup[] = [
  {
    id: "hosting",
    label: "Hosting",
    items: [
      {
        to: ROUTES.cloud,
        label: "Managed Cloud Hosting",
        description: "Instant global edge storefronts, automated backups & SSL — zero DevOps",
        icon: Cloud,
      },
      {
        to: ROUTES.openSource,
        label: "Self-Host Free (Apache-2.0)",
        description: "Run the 18 MB Rust binary on your own server with 0% platform fee",
        icon: Server,
      },
      {
        to: ROUTES.setup,
        label: "5-Minute Server Installer",
        description: "Preflight check, Single/Multi-Tenant mode & instant store provisioning",
        icon: Download,
      },
      {
        to: ROUTES.openSourceHosting,
        label: "VPS, Docker & Edge Specs",
        description: "Verified $5 VPS, Docker & Cloudflare 16-shard deployment guides",
        icon: Layers,
      },
      {
        to: ROUTES.migrate,
        label: "Migrate & Switch",
        description: "Move from Shopify, WooCommerce, Etsy, or between Self-Hosted & Cloud",
        icon: ArrowLeftRight,
      },
    ],
  },
  {
    id: "storefronts",
    label: "Storefronts",
    items: [
      {
        to: ROUTES.templates,
        label: "Storefront Themes",
        description: "Free zero-bloat WCAG 2.1 AA themes & 19 languages built in",
        icon: Palette,
      },
      {
        to: ROUTES.extendBlueprints,
        label: "Starter Store Blueprints",
        description: "1-click vertical recipes for coffee, flash drops, TCG, bakeries & digital",
        icon: Layers,
      },
      {
        to: ROUTES.extend,
        label: "Apps & Extensions",
        description: "Sandboxed micro-apps, NFC link-in-bio, paid DMs & music streaming",
        icon: Puzzle,
      },
      {
        to: ROUTES.showcase,
        label: "Storefront Showcase",
        description: "Real commerce architectures across physical, drop & digital verticals",
        icon: Sparkles,
      },
      {
        to: ROUTES.discover,
        label: "Browse Live Shops",
        description: "Explore active storefronts, products & creator listings on MEOW96",
        icon: Compass,
      },
    ],
  },
  {
    id: "solutions",
    label: "Solutions",
    items: [
      {
        to: ROUTES.cloudAgencies,
        label: "For Agencies & Fleets",
        description: "Manage 10–4,096 isolated client storefronts with lossless client handoffs",
        icon: Briefcase,
      },
      {
        to: ROUTES.cloudVip,
        label: "Enterprise VIP",
        description: "Dedicated Rust clearing houses, Postgres/D1 HA & custom SLAs",
        icon: Crown,
      },
      {
        to: ROUTES.cloudStudio,
        label: "Local Studio & Sync",
        description: "Develop locally with zero daemons & dry-run verify Snapshot v4 bundles",
        icon: Laptop,
      },
      {
        to: ROUTES.compare,
        label: "Compare Platforms",
        description: "Honest fee & architecture breakdowns vs. Shopify, WooCommerce & Etsy",
        icon: Scale,
      },
    ],
  },
  {
    id: "developers",
    label: "Developers",
    items: [
      {
        to: ROUTES.openSourceDevelopers,
        label: "API, Traits & CLI Handbook",
        description: "133 REST routes, 7 swappable I* storage/payment traits & meow96 CLI",
        icon: Code2,
      },
      {
        to: ROUTES.playground,
        label: "Interactive Sandbox",
        description: "Test flash drops, Hamilton 0¢ math & SHA-256 tamper rejection live",
        icon: FlaskConical,
      },
      {
        to: ROUTES.openSourceCommunity,
        label: "Open-Source Commons",
        description: "Apache-2.0 governance, 5% pledge & ADRs 0001–0007",
        icon: HeartHandshake,
      },
    ],
  },
] as const;

export function DesktopPrimaryNav({ ariaLabel }: { ariaLabel: string }) {
  const { pathname } = useLocation();
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setOpenGroupId(null);
  }, [pathname]);

  useEffect(() => {
    if (!openGroupId) return;
    function onPointerDown(e: MouseEvent) {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenGroupId(null);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpenGroupId(null);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openGroupId]);

  const isPricingActive = pathname.startsWith("/pricing");

  return (
    <nav
      ref={navRef}
      aria-label={ariaLabel}
      className="hidden items-center gap-1 lg:flex"
    >
      {PRIMARY_NAV_GROUPS.map((group) => {
        const isOpen = openGroupId === group.id;
        const isActive = isNavGroupActive(group, pathname);
        return (
          <div
            key={group.id}
            className="relative"
            onMouseEnter={() => setOpenGroupId(group.id)}
            onMouseLeave={() => setOpenGroupId((curr) => (curr === group.id ? null : curr))}
          >
            <button
              type="button"
              aria-expanded={isOpen}
              aria-haspopup="menu"
              onClick={() => setOpenGroupId((curr) => (curr === group.id ? null : group.id))}
              className={cn(
                "inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isOpen || isActive
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
              )}
            >
              <span>{group.label}</span>
              <ChevronDown
                className={cn("h-3.5 w-3.5 transition-transform", isOpen && "rotate-180")}
                aria-hidden="true"
              />
            </button>

            {isOpen && (
              <div className="absolute start-0 top-full z-50 pt-2">
                <div
                  role="menu"
                  aria-label={`${group.label} navigation`}
                  className="w-80 rounded-2xl border border-border bg-card p-2 shadow-xl"
                >
                  {group.items.map(({ to, label, description, icon: Icon }) => {
                    const itemActive = pathname === to;
                    return (
                      <Link
                        key={to}
                        to={to}
                        role="menuitem"
                        onClick={() => setOpenGroupId(null)}
                        className={cn(
                          "flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          itemActive
                            ? "bg-accent/70 text-foreground"
                            : "hover:bg-muted/70 text-foreground",
                        )}
                      >
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs font-bold text-foreground">{label}</span>
                          <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                            {description}
                          </span>
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      })}

      <Link
        to={ROUTES.pricing}
        className={cn(
          "inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          isPricingActive
            ? "bg-accent text-accent-foreground"
            : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
        )}
      >
        Pricing
      </Link>
    </nav>
  );
}

export function MobilePrimaryNavList({ onNavigate }: { onNavigate: () => void }) {
  return (
    <div className="max-h-[70dvh] space-y-4 overflow-y-auto">
      {PRIMARY_NAV_GROUPS.map((group) => (
        <div key={group.id}>
          <div className="px-3 font-mono text-[10px] font-bold uppercase tracking-wider text-primary">
            {group.label}
          </div>
          <div className="mt-1 flex flex-col gap-0.5">
            {group.items.map(({ to, label, description, icon: Icon }) => (
              <Link
                key={to}
                to={to}
                onClick={onNavigate}
                className="flex items-start gap-2.5 rounded-xl px-3 py-2 text-foreground hover:bg-muted"
              >
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-sm font-bold leading-tight">{label}</span>
                  <span className="block text-[11px] text-muted-foreground">{description}</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      ))}

      <div className="border-t border-border pt-2">
        <Link
          to={ROUTES.pricing}
          onClick={onNavigate}
          className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold text-foreground hover:bg-muted"
        >
          <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>Pricing &amp; Savings Calculator</span>
        </Link>
      </div>
    </div>
  );
}
