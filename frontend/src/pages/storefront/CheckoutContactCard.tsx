// [LAYER: UI]
import { Link } from "react-router-dom";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";

interface CheckoutContactCardProps {
  slug: string;
  signedInEmail: string | null;
  name: string;
  email: string;
  inputClassName?: string;
  onChangeName: (v: string) => void;
  onChangeEmail: (v: string) => void;
}

export function CheckoutContactCard({
  slug,
  signedInEmail,
  name,
  email,
  inputClassName = "text-base sm:text-sm",
  onChangeName,
  onChangeEmail,
}: CheckoutContactCardProps) {
  const { t } = useI18n();
  return (
    <Card>
      <CardHeader
        title={t("store.checkout.contactSection")}
        description={
          signedInEmail
            ? t("store.checkout.signedInAs", { email: signedInEmail })
            : t("store.ext.checkout.contactDesc")
        }
        actions={
          !signedInEmail && (
            <Link
              to={`${ROUTES.storeAccount(slug)}?returnTo=${encodeURIComponent(ROUTES.storeCheckout(slug))}`}
              className="text-xs font-medium text-primary hover:underline"
            >
              {t("store.account.signInBtn")}
            </Link>
          )
        }
      />
      <CardBody className="grid gap-4 sm:grid-cols-2">
        <Field label={t("store.checkout.fullName")} htmlFor="chk-name" required>
          <Input
            id="chk-name"
            required
            autoComplete="name"
            placeholder={t("store.checkout.fullName")}
            value={name}
            onChange={(e) => onChangeName(e.target.value)}
            className={inputClassName}
          />
        </Field>
        <Field label={t("store.checkout.email")} htmlFor="chk-email" required>
          <Input
            id="chk-email"
            type="email"
            required
            autoComplete="email"
            placeholder={t("store.checkout.email")}
            value={email}
            onChange={(e) => onChangeEmail(e.target.value)}
            className={inputClassName}
          />
        </Field>
      </CardBody>
    </Card>
  );
}
