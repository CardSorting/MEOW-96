// [LAYER: UI]
import { Bike, Store, Truck } from "lucide-react";
import type { LocalDeliveryQuoteResponse, PublicLocalCommerceOptions } from "@/api/local-commerce";
import {
  CheckoutLocalDeliveryNotesPanel,
  CheckoutPickupDetailsPanel,
} from "@/components/storefront/CheckoutPickupDetailsPanel";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import { type CheckoutShippingId, SHIPPING_OPTIONS } from "@/lib/checkout-storage";
import type { LocalPickupCheckoutState } from "@/lib/use-local-commerce-checkout";

export function CheckoutShippingCard({
  line1,
  line2,
  city,
  region,
  postalCode,
  country,
  dropoffPhone,
  deliveryInstructions,
  saveAddress,
  shippingId,
  currency,
  subtotalCents,
  localOptions,
  localQuote,
  localQuoteLoading,
  localQuoteError,
  selfDeliveryQuote,
  selfDeliveryQuoteLoading,
  selfDeliveryQuoteError,
  pickupState,
  onChangeLine1,
  onChangeLine2,
  onChangeCity,
  onChangeRegion,
  onChangePostalCode,
  onChangeCountry,
  onChangeDropoffPhone,
  onChangeDeliveryInstructions,
  onChangeSaveAddress,
  onChangeShippingId,
}: {
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  dropoffPhone: string;
  deliveryInstructions: string;
  saveAddress: boolean;
  shippingId: CheckoutShippingId;
  currency: string;
  subtotalCents: number;
  localOptions: PublicLocalCommerceOptions | null;
  localQuote: LocalDeliveryQuoteResponse | null;
  localQuoteLoading: boolean;
  localQuoteError: string | null;
  selfDeliveryQuote: LocalDeliveryQuoteResponse | null;
  selfDeliveryQuoteLoading: boolean;
  selfDeliveryQuoteError: string | null;
  pickupState: LocalPickupCheckoutState;
  onChangeLine1: (v: string) => void;
  onChangeLine2: (v: string) => void;
  onChangeCity: (v: string) => void;
  onChangeRegion: (v: string) => void;
  onChangePostalCode: (v: string) => void;
  onChangeCountry: (v: string) => void;
  onChangeDropoffPhone: (v: string) => void;
  onChangeDeliveryInstructions: (v: string) => void;
  onChangeSaveAddress: (v: boolean) => void;
  onChangeShippingId: (id: CheckoutShippingId) => void;
}) {
  const { t, formatMoney } = useI18n();
  const isPickup = shippingId === "local_pickup";
  const isLocalDelivery =
    shippingId === "local_courier_uber" || shippingId === "local_delivery_self";
  const hasAddress = Boolean(line1.trim() && city.trim() && postalCode.trim());
  const useSelfThreshold =
    shippingId === "local_delivery_self" ||
    (Boolean(localOptions?.self_delivery_enabled) && !localOptions?.local_delivery_enabled);
  const freeThresh = useSelfThreshold
    ? (localOptions?.self_delivery_free_over_cents ?? localOptions?.free_delivery_over_cents)
    : localOptions?.free_delivery_over_cents;
  const freeTargetLabel = useSelfThreshold
    ? t("store.ext.checkout.localStoreDelivery")
    : t("store.ext.checkout.localCourier");
  const remainingForFree =
    (localOptions?.local_delivery_enabled || localOptions?.self_delivery_enabled) &&
    typeof freeThresh === "number" &&
    freeThresh > 0 &&
    subtotalCents < freeThresh
      ? freeThresh - subtotalCents
      : 0;
  const shippingLabelMap: Record<string, { label: string; eta: string }> = {
    standard: { label: t("store.checkout.shipStandard"), eta: t("store.checkout.shipStandardEta") },
    express: { label: t("store.checkout.shipExpress"), eta: t("store.checkout.shipExpressEta") },
    overnight: { label: t("store.checkout.shipOvernight"), eta: t("store.checkout.shipOvernightEta") },
  };
  return (
    <>
      <Card>
        <CardHeader
          title={t("store.checkout.shippingSection")}
          description={
            isPickup
              ? t("store.ext.checkout.pickupAddressNote")
              : t("store.ext.checkout.shippingAddressNote")
          }
        />
        <CardBody className="space-y-4">
          {isPickup && (
            <div className="rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-foreground">
              {t("store.ext.checkout.freePickupAt", {
                location: `${localOptions?.pickup_label || t("store.ext.checkout.storeCounter")}${localOptions?.pickup_city ? ` (${localOptions.pickup_city}, ${localOptions.pickup_state ?? ""})` : ""}`,
              })}
            </div>
          )}
          <Field label={t("store.checkout.address1")} htmlFor="chk-line1" required={!isPickup}>
            <Input
              id="chk-line1"
              required={!isPickup}
              autoComplete="address-line1"
              placeholder={t("store.checkout.address1")}
              value={line1}
              onChange={(e) => onChangeLine1(e.target.value)}
              className="min-h-11 text-base sm:text-sm"
            />
          </Field>
          <Field label={t("store.checkout.address2")} htmlFor="chk-line2">
            <Input
              id="chk-line2"
              autoComplete="address-line2"
              placeholder={t("store.checkout.address2")}
              value={line2}
              onChange={(e) => onChangeLine2(e.target.value)}
              className="min-h-11 text-base sm:text-sm"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("store.checkout.city")} htmlFor="chk-city" required={!isPickup}>
              <Input
                id="chk-city"
                required={!isPickup}
                autoComplete="address-level2"
                placeholder={t("store.checkout.city")}
                value={city}
                onChange={(e) => onChangeCity(e.target.value)}
                className="min-h-11 text-base sm:text-sm"
              />
            </Field>
            <Field label={t("store.checkout.region")} htmlFor="chk-region">
              <Input
                id="chk-region"
                autoComplete="address-level1"
                placeholder={t("store.checkout.region")}
                value={region}
                onChange={(e) => onChangeRegion(e.target.value)}
                className="min-h-11 text-base sm:text-sm"
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("store.checkout.postalCode")} htmlFor="chk-zip" required={!isPickup}>
              <Input
                id="chk-zip"
                required={!isPickup}
                autoComplete="postal-code"
                placeholder={t("store.checkout.postalCode")}
                value={postalCode}
                onChange={(e) => onChangePostalCode(e.target.value)}
                className="min-h-11 text-base sm:text-sm"
              />
            </Field>
            <Field label={t("store.checkout.country")} htmlFor="chk-country" required={!isPickup}>
              <Select
                id="chk-country"
                required={!isPickup}
                autoComplete="country"
                value={country}
                onChange={(e) => onChangeCountry(e.target.value)}
                className="min-h-11 text-base sm:text-sm"
              >
                <option value="US">United States (US)</option>
                <option value="CA">Canada (CA)</option>
                <option value="GB">United Kingdom (GB)</option>
                <option value="DE">Germany (DE)</option>
                <option value="FR">France (FR)</option>
                <option value="AU">Australia (AU)</option>
              </Select>
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={
                isLocalDelivery
                  ? t("store.ext.checkout.phoneRequired")
                  : t("store.ext.checkout.phoneOptional")
              }
              htmlFor="chk-phone"
              required={isLocalDelivery}
            >
              <Input
                id="chk-phone"
                type="tel"
                required={isLocalDelivery}
                autoComplete="tel"
                placeholder="+1 (415) 555-0199"
                value={dropoffPhone}
                onChange={(e) => onChangeDropoffPhone(e.target.value)}
                className="min-h-11 text-base sm:text-sm"
              />
            </Field>
            <Field label={t("store.ext.checkout.deliveryNotes")} htmlFor="chk-delivery-notes">
              <Input
                id="chk-delivery-notes"
                placeholder={t("store.ext.checkout.deliveryNotesPlaceholder")}
                value={deliveryInstructions}
                onChange={(e) => onChangeDeliveryInstructions(e.target.value)}
                className="min-h-11 text-base sm:text-sm"
              />
            </Field>
          </div>

          <label className="inline-flex items-center gap-2 pt-1 text-xs text-muted-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={saveAddress}
              onChange={(e) => onChangeSaveAddress(e.target.checked)}
              className="rounded border-input"
            />
            <span>{t("store.checkout.saveAddress")}</span>
          </label>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={t("store.checkout.deliverySection")}
          description={t("store.ext.checkout.deliveryDesc")}
          actions={<Truck className="h-4 w-4 text-primary" aria-hidden="true" />}
        />
        <CardBody>
          {remainingForFree > 0 && (
            <div className="mb-3 rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-foreground">
              {t("store.ext.checkout.addMoreForFree", {
                amount: formatMoney(remainingForFree, currency),
                method: freeTargetLabel,
              })}
            </div>
          )}
          <div role="radiogroup" aria-label={t("store.checkout.deliverySection")} className="space-y-2.5">
            {localOptions?.self_delivery_enabled && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  role="radio"
                  aria-checked={shippingId === "local_delivery_self"}
                  onClick={() => onChangeShippingId("local_delivery_self")}
                  className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3.5 text-start transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    shippingId === "local_delivery_self"
                      ? "border-primary bg-accent/30"
                      : "border-border bg-background hover:bg-muted/40"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-foreground">
                      <Truck className="h-4 w-4 text-primary" aria-hidden="true" />
                      {t("store.ext.checkout.localStoreDelivery")}
                      <Badge tone="success">{t("store.ext.checkout.directFromStore")}</Badge>
                    </div>
                    {selfDeliveryQuoteLoading ? (
                      <div className="text-xs text-muted-foreground">
                        {t("common.loading")}
                      </div>
                    ) : selfDeliveryQuoteError ? (
                      <div className="text-xs text-destructive">{selfDeliveryQuoteError}</div>
                    ) : !hasAddress ? (
                      <div className="text-xs text-muted-foreground">
                        {t("store.ext.checkout.enterAddressForQuote")}
                      </div>
                    ) : selfDeliveryQuote && !selfDeliveryQuote.eligible ? (
                      <div className="text-xs text-destructive">
                        {selfDeliveryQuote.ineligible_reason}
                      </div>
                    ) : (
                      <div className="space-y-1 text-xs text-muted-foreground">
                        <div>
                          {localOptions.self_delivery_window_note ||
                            t("store.ext.checkout.etaMinutes", { minutes: localOptions.self_delivery_eta_minutes ?? 120 })}
                        </div>
                        {selfDeliveryQuote?.verification_required &&
                          selfDeliveryQuote.verification_required.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {selfDeliveryQuote.verification_required.map((req) => (
                                <Badge key={req} tone="neutral">
                                  {req}
                                </Badge>
                              ))}
                            </div>
                          )}
                      </div>
                    )}
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-foreground">
                    {selfDeliveryQuote?.eligible
                      ? selfDeliveryQuote.customer_fee_cents === 0
                        ? t("store.checkout.free")
                        : formatMoney(selfDeliveryQuote.customer_fee_cents, currency)
                      : typeof localOptions.self_delivery_fee_cents === "number"
                        ? localOptions.self_delivery_fee_cents === 0
                          ? t("store.checkout.free")
                          : formatMoney(localOptions.self_delivery_fee_cents, currency)
                        : t("store.checkout.free")}
                  </span>
                </button>
                {hasAddress &&
                  !selfDeliveryQuoteLoading &&
                  selfDeliveryQuote &&
                  !selfDeliveryQuote.eligible && (
                    <div className="flex flex-wrap items-center gap-2 ps-1 text-[11px]">
                      {localOptions.pickup_enabled && (
                        <button
                          type="button"
                          onClick={() => onChangeShippingId("local_pickup")}
                          className="cursor-pointer font-semibold text-primary hover:underline"
                        >
                          {t("store.ext.checkout.localPickup")}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onChangeShippingId("standard")}
                        className="cursor-pointer font-semibold text-primary hover:underline"
                      >
                        {t("store.checkout.shipStandard")}
                      </button>
                    </div>
                  )}
              </div>
            )}

            {localOptions?.local_delivery_enabled && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  role="radio"
                  aria-checked={shippingId === "local_courier_uber"}
                  onClick={() => onChangeShippingId("local_courier_uber")}
                  className={`flex w-full items-start justify-between gap-3 rounded-xl border p-3.5 text-start transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    shippingId === "local_courier_uber"
                      ? "border-primary bg-accent/30"
                      : "border-border bg-background hover:bg-muted/40"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-foreground">
                      <Bike className="h-4 w-4 text-primary" aria-hidden="true" />
                      {t("store.ext.checkout.localCourier")}
                      <Badge tone="primary">{t("store.ext.checkout.sameDay")}</Badge>
                    </div>
                    {localQuoteLoading ? (
                      <div className="text-xs text-muted-foreground">
                        {t("common.loading")}
                      </div>
                    ) : localQuoteError ? (
                      <div className="text-xs text-destructive">{localQuoteError}</div>
                    ) : !hasAddress ? (
                      <div className="text-xs text-muted-foreground">
                        {t("store.ext.checkout.enterAddressForQuote")}
                      </div>
                    ) : localQuote && !localQuote.eligible ? (
                      <div className="text-xs text-destructive">{localQuote.ineligible_reason}</div>
                    ) : localQuote?.eligible ? (
                      <div className="space-y-1 text-xs text-muted-foreground">
                        <div>
                          {t("store.ext.checkout.etaMinutes", { minutes: localQuote.dropoff_eta_minutes ?? 35 })}
                          {localQuote.subsidized_cents > 0 && (
                            <span className="ms-1.5 font-medium text-emerald-700 dark:text-emerald-300">
                              · -{formatMoney(localQuote.subsidized_cents, currency)}
                            </span>
                          )}
                        </div>
                        {localQuote.verification_required.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {localQuote.verification_required.map((req) => (
                              <Badge key={req} tone="neutral">
                                {req}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-foreground">
                    {localQuote?.eligible
                      ? localQuote.customer_fee_cents === 0
                        ? t("store.checkout.free")
                        : formatMoney(localQuote.customer_fee_cents, currency)
                      : "—"}
                  </span>
                </button>
                {hasAddress && !localQuoteLoading && localQuote && !localQuote.eligible && (
                  <div className="flex flex-wrap items-center gap-2 ps-1 text-[11px]">
                    {localOptions.pickup_enabled && (
                      <button
                        type="button"
                        onClick={() => onChangeShippingId("local_pickup")}
                        className="cursor-pointer font-semibold text-primary hover:underline"
                      >
                        {t("store.ext.checkout.localPickup")}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onChangeShippingId("standard")}
                      className="cursor-pointer font-semibold text-primary hover:underline"
                    >
                      {t("store.checkout.shipStandard")}
                    </button>
                  </div>
                )}
              </div>
            )}

            {localOptions?.pickup_enabled && (
              <div className="space-y-2.5">
                <button
                  type="button"
                  role="radio"
                  aria-checked={shippingId === "local_pickup"}
                  onClick={() => onChangeShippingId("local_pickup")}
                  className={`flex min-h-11 w-full items-start justify-between gap-3 rounded-xl border p-3.5 text-start transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    shippingId === "local_pickup"
                      ? "border-primary bg-accent/30"
                      : "border-border bg-background hover:bg-muted/40"
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-foreground">
                      <Store className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      {t("store.ext.checkout.localPickup")}
                      {pickupState.pickupConfig.curbsideEnabled && (
                        <Badge tone="neutral">{t("store.ext.checkout.curbside")}</Badge>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {pickupState.asapEta.label}
                      {" · "}
                      {localOptions.pickup_label || t("store.ext.checkout.storeCounter")}
                      {localOptions.pickup_city
                        ? ` (${localOptions.pickup_city}, ${localOptions.pickup_state ?? ""})`
                        : ""}
                    </div>
                    {(localOptions.store_hours_note || pickupState.pickupConfig.parkingInstructions) && (
                      <div className="text-[11px] text-muted-foreground">
                        {[localOptions.store_hours_note, pickupState.pickupConfig.parkingInstructions]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    )}
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-foreground">{t("store.checkout.free")}</span>
                </button>

                {isPickup && (
                  <CheckoutPickupDetailsPanel
                    localOptions={localOptions}
                    pickupState={pickupState}
                  />
                )}
              </div>
            )}

            {isLocalDelivery && (
              <CheckoutLocalDeliveryNotesPanel pickupState={pickupState} />
            )}

            {SHIPPING_OPTIONS.map((opt) => {
              const selected = shippingId === opt.id;
              const translated = shippingLabelMap[opt.id];
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onChangeShippingId(opt.id)}
                  className={`flex w-full items-center justify-between rounded-xl border p-3.5 text-start transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    selected
                      ? "border-primary bg-accent/30"
                      : "border-border bg-background hover:bg-muted/40"
                  }`}
                >
                  <div>
                    <div className="text-sm font-semibold text-foreground">{translated?.label ?? opt.label}</div>
                    <div className="text-xs text-muted-foreground">{translated?.eta ?? opt.eta}</div>
                  </div>
                  <span className="text-sm font-semibold text-foreground">
                    {opt.cents === 0 ? t("store.checkout.free") : formatMoney(opt.cents, currency)}
                  </span>
                </button>
              );
            })}
          </div>
        </CardBody>
      </Card>
    </>
  );
}
