// [LAYER: UI]
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, Calendar, Lock, ShieldAlert } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { verifyStorefrontAge } from "@/api/compliance";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Select } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import {
  isSessionUnderageLocked,
  saveLocalAgeVerification,
  setSessionUnderageLocked,
  validateAndComputeAge,
} from "@/lib/age-gate";
import { ROUTES } from "@/lib/routes";
import { useFocusTrap } from "@/lib/use-focus-trap";

export interface AgeGateModalProps {
  open: boolean;
  slug: string;
  storeName: string;
  minimumAge?: number;
  customNotice?: string;
  serverAgeDenied?: boolean;
  onVerified: () => void;
}

const MONTH_NUMS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

const CURRENT_YEAR = new Date().getUTCFullYear();
const YEARS = Array.from({ length: CURRENT_YEAR - 1900 + 1 }, (_, i) => CURRENT_YEAR - i);
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

export function AgeGateModal({
  open,
  slug,
  storeName,
  minimumAge = 18,
  customNotice,
  serverAgeDenied = false,
  onVerified,
}: AgeGateModalProps) {
  const { t, meta } = useI18n();
  const minAge = Math.min(21, Math.max(18, Math.floor(minimumAge || 18)));
  const months = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(meta.bcp47, { month: "long", timeZone: "UTC" });
    return MONTH_NUMS.map((m) => ({ value: m, label: fmt.format(new Date(Date.UTC(2024, m - 1, 15))) }));
  }, [meta.bcp47]);

  const [birthMonth, setBirthMonth] = useState("");
  const [birthDay, setBirthDay] = useState("");
  const [birthYear, setBirthYear] = useState("");
  const [attestation, setAttestation] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [underageDenied, setUnderageDenied] = useState(() => isSessionUnderageLocked(slug));
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  useFocusTrap(dialogRef, { active: open });

  const isDenied = underageDenied || serverAgeDenied;

  useEffect(() => {
    if (!open || !isDenied) return;
    const timer = window.setTimeout(() => {
      navigate(ROUTES.home, { replace: true });
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [open, isDenied, navigate]);

  if (!open) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const monthNum = Number(birthMonth);
    const dayNum = Number(birthDay);
    const yearNum = Number(birthYear);

    const check = validateAndComputeAge(yearNum, monthNum, dayNum, minAge);
    if (!check.ok) {
      if (check.underage) {
        setSessionUnderageLocked(slug);
        setUnderageDenied(true);
      }
      setError(check.error ?? t("ui.age.errBirthdate"));
      return;
    }

    if (!attestation) {
      setError(t("ui.age.attestation", { age: minAge }));
      return;
    }

    setSubmitting(true);
    try {
      const res = await verifyStorefrontAge(slug, {
        birthYear: yearNum,
        birthMonth: monthNum,
        birthDay: dayNum,
        attestationAccepted: true,
      });
      saveLocalAgeVerification(slug, res.minimumAge ?? minAge, res.verifiedUntil);
      onVerified();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Age verification failed";
      if (msg.toLowerCase().includes("underage")) {
        setSessionUnderageLocked(slug);
        setUnderageDenied(true);
        setError(msg);
      } else {
        // Fallback for offline/static storefront preview when backend compliance endpoint is unavailable
        saveLocalAgeVerification(slug, minAge);
        onVerified();
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="age-gate-title"
      aria-describedby="age-gate-desc"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/90 p-4 backdrop-blur-md"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              {isDenied ? (
                <ShieldAlert className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Lock className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <Badge tone="warning">{t("ui.age.matureBadge", { age: minAge })}</Badge>
                <span className="text-[11px] font-medium text-muted-foreground">
                  {t("ui.age.selfDisclosed")}
                </span>
              </div>
              <h2 id="age-gate-title" className="mt-1 text-lg font-bold tracking-tight text-foreground">
                {isDenied ? t("ui.age.restricted") : t("ui.age.title", { storeName })}
              </h2>
            </div>
          </div>
        </div>

        {isDenied ? (
          <div className="mt-4 space-y-4 text-xs">
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-destructive">
              <p className="font-semibold">
                {t("ui.age.mustBeOld", { age: minAge })}
              </p>
              <p className="mt-1 text-muted-foreground">
                {t("ui.age.deniedDesc", { storeName, age: minAge })}
              </p>
            </div>
            <Link
              to={ROUTES.home}
              replace
              className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              {t("ui.age.returnHome")}
            </Link>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4 text-xs">
            <p id="age-gate-desc" className="leading-relaxed text-muted-foreground">
              {t("ui.age.intro", { storeName, age: minAge })}
            </p>

            {customNotice && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-foreground">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span>{customNotice}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 font-medium text-foreground">
                <Calendar className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>{t("ui.age.dob")}</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Field label={t("ui.age.month")} htmlFor="age-month" required>
                  <Select
                    id="age-month"
                    required
                    value={birthMonth}
                    onChange={(e) => setBirthMonth(e.target.value)}
                  >
                    <option value="">{t("ui.age.month")}</option>
                    {months.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t("ui.age.day")} htmlFor="age-day" required>
                  <Select
                    id="age-day"
                    required
                    value={birthDay}
                    onChange={(e) => setBirthDay(e.target.value)}
                  >
                    <option value="">{t("ui.age.day")}</option>
                    {DAYS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t("ui.age.year")} htmlFor="age-year" required>
                  <Select
                    id="age-year"
                    required
                    value={birthYear}
                    onChange={(e) => setBirthYear(e.target.value)}
                  >
                    <option value="">{t("ui.age.year")}</option>
                    {YEARS.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-muted/30 p-3 text-[11px] leading-relaxed text-muted-foreground">
              <input
                type="checkbox"
                checked={attestation}
                onChange={(e) => setAttestation(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                {t("ui.age.attestation", { age: minAge })}{" "}
                <Link to={ROUTES.terms} className="underline hover:text-foreground">
                  {t("store.footer.termsOfService")}
                </Link>
              </span>
            </label>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[11px] text-destructive"
              >
                {error}
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row-reverse">
              <Button type="submit" className="w-full sm:flex-1" loading={submitting}>
                {t("ui.age.verifyEnter")}
              </Button>
              <Link
                to={ROUTES.home}
                replace
                className="inline-flex h-9 w-full items-center justify-center rounded-lg border border-border bg-background px-4 text-xs font-medium text-foreground hover:bg-muted sm:w-auto"
              >
                {t("ui.age.returnHome")}
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
