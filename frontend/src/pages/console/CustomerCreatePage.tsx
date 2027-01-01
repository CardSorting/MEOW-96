// [LAYER: UI]
import { useState, type FormEvent } from "react";
import { ArrowLeft, Mail, Phone, UserPlus, Users } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { createCustomer } from "@/api/console";
import { Badge, formatStatusLabel } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { ROUTES } from "@/lib/routes";
import { NoStoreState } from "./NoStoreState";

const SEGMENT_OPTIONS = [
  { value: "standard", label: "Standard" },
  { value: "vip", label: "VIP" },
  { value: "repeat", label: "Repeat Buyer" },
  { value: "wholesale", label: "Wholesale" },
  { value: "lead", label: "Lead / Prospect" },
];

export function CustomerCreatePage() {
  const { activeSlug } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [segment, setSegment] = useState("standard");
  const [busy, setBusy] = useState(false);

  if (!activeSlug) {
    return <NoStoreState description="Select a store to add customer records." />;
  }

  const trimmedName = name.trim();
  const trimmedEmail = email.trim();
  const initials =
    trimmedName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "C";

  async function submitCustomer(addAnother: boolean) {
    if (!activeSlug || !trimmedName || !trimmedEmail) return;
    setBusy(true);
    try {
      const created = await createCustomer(activeSlug, {
        name: trimmedName,
        email: trimmedEmail,
        ...(phone.trim() ? { phone: phone.trim() } : {}),
        ...(segment ? { segment } : {}),
      });
      toast({
        kind: "success",
        title: "Customer created",
        description: `${created.name} (${created.email})`,
      });
      if (addAnother) {
        setName("");
        setEmail("");
        setPhone("");
        setSegment("standard");
      } else {
        navigate(ROUTES.consoleCustomerDetail(created.customer_id));
      }
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to create customer",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void submitCustomer(false);
  }

  return (
    <div className="w-full space-y-6">
      <PageHeader
        title={t("console.ext.customers.addCustomer")}
        description={t("console.ext.customers.subtitle")}
        actions={
          <Link
            to={ROUTES.consoleCustomers}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            {t("console.nav.customers")}
          </Link>
        }
      />

      <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <div className="space-y-6 lg:col-span-8">
          <Card>
            <CardHeader
              title="Customer Overview"
              description="Primary contact identity used to unify orders, support tickets, and storefront profiles."
            />
            <CardBody className="space-y-4">
              <Field label={t("store.account.fullName")} htmlFor="cust-new-name" required>
                <Input
                  id="cust-new-name"
                  required
                  placeholder="e.g. Jordan Rivera"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("store.checkout.email")} htmlFor="cust-new-email" required>
                  <Input
                    id="cust-new-email"
                    type="email"
                    required
                    placeholder="jordan@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </Field>
                <Field label="Phone Number" htmlFor="cust-new-phone" hint={t("common.optional")}>
                  <Input
                    id="cust-new-phone"
                    type="tel"
                    placeholder="+1 (555) 010-2000"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </Field>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Segmentation"
              description="Group this customer for targeted filtering and CRM reporting."
            />
            <CardBody>
              <Field label="Customer Segment" htmlFor="cust-new-segment">
                <Select
                  id="cust-new-segment"
                  value={segment}
                  onChange={(e) => setSegment(e.target.value)}
                >
                  {SEGMENT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </CardBody>
          </Card>
        </div>

        <aside className="space-y-4 lg:col-span-4">
          <Card>
            <CardHeader title={t("console.ext.common.preview")} />
            <CardBody className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-primary/25 bg-primary/10 text-sm font-bold text-primary">
                  {initials}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {trimmedName || "New Customer"}
                  </p>
                  <Badge tone={segment === "vip" ? "primary" : "neutral"}>
                    {formatStatusLabel(segment || "standard")}
                  </Badge>
                </div>
              </div>

              <div className="space-y-2 border-t border-border/70 pt-3 text-xs text-muted-foreground">
                <div className="flex items-center gap-2">
                  <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{trimmedEmail || "No email entered"}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{phone.trim() || "No phone provided"}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Orders auto-link by email</span>
                </div>
              </div>

              <div className="space-y-2 border-t border-border/70 pt-3">
                <Button
                  type="submit"
                  size="sm"
                  loading={busy}
                  disabled={!trimmedName || !trimmedEmail}
                  className="w-full"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("common.save")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={busy}
                  disabled={!trimmedName || !trimmedEmail}
                  onClick={() => void submitCustomer(true)}
                  className="w-full"
                >
                  Save &amp; Add Another
                </Button>
              </div>
            </CardBody>
          </Card>
        </aside>
      </form>
    </div>
  );
}
