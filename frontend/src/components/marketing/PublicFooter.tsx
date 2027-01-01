// [LAYER: UI]
import { Link } from "react-router-dom";
import { Meow96Mark } from "@/components/ui/Meow96Mark";
import { hasAdminSurfaceAccess } from "@/lib/admin-access";
import { useAuth } from "@/lib/auth-context";
import { ROUTES } from "@/lib/routes";

export function PublicFooter({ extraBottomPadding = false }: { extraBottomPadding?: boolean }) {
  const { principal } = useAuth();

  return (
    <footer
      className={`border-t border-border bg-card pt-12 ${
        extraBottomPadding ? "pb-24 lg:pb-12" : "pb-12"
      }`}
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {/* Brand + Mikan Verification Card */}
          <div className="space-y-3 lg:col-span-1">
            <Link
              to={ROUTES.home}
              className="inline-flex items-center gap-2 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Meow96Mark size={30} />
              <span className="meow-font-studio text-base font-bold text-foreground">
                MEOW<span className="text-[#ff6b1a]">96</span>
              </span>
            </Link>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Own your branded storefront and keep more of every sale. Physical goods, local
              pickup and delivery, digital downloads, gift cards, and direct Stripe payouts.
            </p>
            <div className="flex items-center gap-2.5 rounded-2xl border border-border bg-background p-2.5">
              <img
                src="/mascots/meow96-guardian.webp"
                alt="Mikan winking with the MEOW96 paw verification shield"
                width={40}
                height={40}
                loading="lazy"
                decoding="async"
                className="h-10 w-10 shrink-0 rounded-xl border border-[#ff6b1a]/40 object-cover"
              />
              <p className="text-[11px] leading-snug text-muted-foreground">
                <strong className="font-bold text-foreground">Mikan-verified:</strong>{" "}
                Direct Stripe payouts · Zero-oversell drops · Exact refunds.
              </p>
            </div>
          </div>

          {/* Self-Host & Developers */}
          <div>
            <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-foreground">
              Self-Host &amp; Developers
            </h3>
            <ul className="mt-3 space-y-2 text-xs text-muted-foreground">
              <li>
                <Link to={ROUTES.openSource} className="font-semibold text-foreground hover:text-primary">
                  Self-Host Free (Apache-2.0)
                </Link>
              </li>
              <li>
                <Link to={ROUTES.openSourceHosting} className="hover:text-foreground">
                  VPS, Docker &amp; Edge Specs
                </Link>
              </li>
              <li>
                <Link to={ROUTES.openSourceDevelopers} className="hover:text-foreground">
                  API, Traits &amp; CLI Handbook
                </Link>
              </li>
              <li>
                <Link to={ROUTES.openSourceCommunity} className="hover:text-foreground">
                  Open-Source Commons
                </Link>
              </li>
              <li>
                <Link to={ROUTES.setup} className="hover:text-foreground">
                  5-Minute Server Installer
                </Link>
              </li>
              <li>
                <Link to={ROUTES.extend} className="hover:text-foreground">
                  Apps &amp; Extensions
                </Link>
              </li>
              <li>
                <Link to={ROUTES.extendBlueprints} className="hover:text-foreground">
                  Starter Store Blueprints
                </Link>
              </li>
              <li>
                <Link to={ROUTES.showcase} className="hover:text-foreground">
                  Storefront Showcase
                </Link>
              </li>
              <li>
                <Link to={ROUTES.playground} className="hover:text-foreground">
                  Interactive Sandbox
                </Link>
              </li>
            </ul>
          </div>

          {/* Managed Cloud & Storefronts */}
          <div>
            <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-foreground">
              Managed Cloud &amp; Storefronts
            </h3>
            <ul className="mt-3 space-y-2 text-xs text-muted-foreground">
              <li>
                <Link to={ROUTES.cloud} className="font-semibold text-primary hover:underline">
                  Managed Cloud Hosting
                </Link>
              </li>
              <li>
                <Link to={ROUTES.cloudAgencies} className="hover:text-foreground">
                  For Agencies &amp; Fleets
                </Link>
              </li>
              <li>
                <Link to={ROUTES.cloudVip} className="hover:text-foreground">
                  Enterprise VIP
                </Link>
              </li>
              <li>
                <Link to={ROUTES.cloudStudio} className="hover:text-foreground">
                  Local Studio &amp; Snapshot Sync
                </Link>
              </li>
              <li>
                <Link to={ROUTES.pricing} className="hover:text-foreground">
                  Plans &amp; Savings Calculator
                </Link>
              </li>
              <li>
                <Link to={ROUTES.templates} className="hover:text-foreground">
                  Storefront Themes
                </Link>
              </li>
              <li>
                <Link to={ROUTES.discover} className="hover:text-foreground">
                  Browse Live Shops
                </Link>
              </li>
              <li>
                <Link to={ROUTES.migrate} className="hover:text-foreground">
                  Migrate From Shopify / Woo
                </Link>
              </li>
              <li>
                <Link to={ROUTES.consoleAuth} className="hover:text-foreground">
                  Merchant Console
                </Link>
              </li>
              {hasAdminSurfaceAccess(principal) && (
                <li>
                  <Link to={ROUTES.adminRoot} className="hover:text-foreground">
                    Platform Admin
                  </Link>
                </li>
              )}
            </ul>
          </div>

          {/* Ownership & Portability */}
          <div>
            <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-foreground">
              Ownership &amp; Portability
            </h3>
            <ul className="mt-3 space-y-2 text-xs text-muted-foreground">
              <li>
                <span className="font-semibold text-foreground">Apache-2.0 · 0% Self-Host Rent</span>
              </li>
              <li>
                <span>SHA-256 Snapshot v4 Portability</span>
              </li>
              <li>
                <span>19 Languages &amp; RTL Arabic Included</span>
              </li>
              <li>
                <Link to={ROUTES.terms} className="hover:text-foreground">
                  Terms &amp; Service Agreements
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row">
          <p className="font-mono text-[11px]">
            MEOW96 · Independent Storefronts &amp; Direct Payouts
          </p>
          <p className="font-mono text-[11px]">
            Zero-oversell checkout · Exact line-item refunds · 19 locales
          </p>
        </div>
      </div>
    </footer>
  );
}
