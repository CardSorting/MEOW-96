// [LAYER: UI]
/// <reference types="vite/client" />
import { lazy, type ComponentType } from "react";

interface MessengerOrderContext {
  orderId?: string;
  productTitle?: string;
  pagePath?: string;
  cartItemCount?: number;
}

interface StoreMessengerWidgetProps {
  slug: string;
  storeName: string;
  logoUrl?: string;
  welcomeMessage?: string;
  supportEmail?: string;
  presence?: "online" | "away" | "offline";
  context?: MessengerOrderContext;
  currency?: string;
  hidden?: boolean;
  defaultOpen?: boolean;
  defaultTab?: "home" | "messages" | "help";
}

export const LazyStoreMessengerWidget: ComponentType<StoreMessengerWidgetProps> | null = lazy(
  async () => {
    const mod = await import("../components/storefront/StoreMessengerWidget");
    const Comp = (mod.StoreMessengerWidget ??
      (mod as { default?: ComponentType<StoreMessengerWidgetProps> }).default) as
      | ComponentType<StoreMessengerWidgetProps>
      | undefined;
    return {
      default: Comp ?? (() => null),
    };
  },
);
