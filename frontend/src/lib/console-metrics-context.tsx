// [LAYER: UI]
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { onCacheInvalidation } from "@/api/cache-bus";
import { getMerchantCreatorOverview } from "@/api/compliance";
import { getOpsOverview, peekOpsOverview } from "@/api/console";
import { useAuth } from "@/lib/auth-context";

interface ConsoleLiveMetrics {
  unfulfilledOrders: number;
  lowStockCount: number;
  openTickets: number;
  unreadMessages: number;
  totalProducts: number;
  totalOrders: number;
  totalCustomers: number;
  loaded: boolean;
  refreshMetrics: (force?: boolean) => Promise<void>;
}

const DEFAULT_METRICS: ConsoleLiveMetrics = {
  unfulfilledOrders: 0,
  lowStockCount: 0,
  openTickets: 0,
  unreadMessages: 0,
  totalProducts: 0,
  totalOrders: 0,
  totalCustomers: 0,
  loaded: false,
  refreshMetrics: async () => undefined,
};

const ConsoleMetricsContext = createContext<ConsoleLiveMetrics>(DEFAULT_METRICS);

export function ConsoleMetricsProvider({ children }: { children: ReactNode }) {
  const { activeSlug, principal } = useAuth();
  const [counts, setCounts] = useState({
    unfulfilledOrders: 0,
    lowStockCount: 0,
    openTickets: 0,
    unreadMessages: 0,
    totalProducts: 0,
    totalOrders: 0,
    totalCustomers: 0,
    loaded: false,
  });

  const metricsReqIdRef = useRef(0);

  const refreshMetrics = useCallback(
    async (force = false) => {
      const reqId = ++metricsReqIdRef.current;
      if (!activeSlug || !principal) {
        setCounts({
          unfulfilledOrders: 0,
          lowStockCount: 0,
          openTickets: 0,
          unreadMessages: 0,
          totalProducts: 0,
          totalOrders: 0,
          totalCustomers: 0,
          loaded: false,
        });
        return;
      }
      const cachedOv = activeSlug ? peekOpsOverview(activeSlug) : null;
      if (cachedOv && !force) {
        const orders = cachedOv.orders ?? [];
        const inventory = cachedOv.inventory ?? [];
        const tickets = cachedOv.tickets ?? [];
        const products = cachedOv.products ?? [];
        const customers = cachedOv.customers ?? [];
        setCounts((prev) => ({
          ...prev,
          unfulfilledOrders: orders.filter(
            (o) =>
              o.fulfillment_status.toLowerCase() !== "fulfilled" &&
              o.status.toLowerCase() !== "cancelled" &&
              o.status.toLowerCase() !== "refunded",
          ).length,
          lowStockCount: inventory.filter((i) => i.available <= i.reorder_point).length,
          openTickets: tickets.filter((t) => {
            const s = t.status.toLowerCase();
            return s !== "resolved" && s !== "closed";
          }).length,
          totalProducts: products.length,
          totalOrders: orders.length,
          totalCustomers: customers.length,
          loaded: true,
        }));
      }
      try {
        const ov = await getOpsOverview(activeSlug, force);
        if (reqId !== metricsReqIdRef.current) return;
        const orders = ov.orders ?? [];
        const inventory = ov.inventory ?? [];
        const tickets = ov.tickets ?? [];
        const products = ov.products ?? [];
        const customers = ov.customers ?? [];

        const unfulfilledOrders = orders.filter(
          (o) =>
            o.fulfillment_status.toLowerCase() !== "fulfilled" &&
            o.status.toLowerCase() !== "cancelled" &&
            o.status.toLowerCase() !== "refunded",
        ).length;
        const lowStockCount = inventory.filter(
          (i) => i.available <= i.reorder_point,
        ).length;
        const openTickets = tickets.filter((t) => {
          const s = t.status.toLowerCase();
          return s !== "resolved" && s !== "closed";
        }).length;

        setCounts((prev) => ({
          ...prev,
          unfulfilledOrders,
          lowStockCount,
          openTickets,
          totalProducts: products.length,
          totalOrders: orders.length,
          totalCustomers: customers.length,
          loaded: true,
        }));

        // Defer non-critical unread DM badge fetch until after primary ops overview settles
        void getMerchantCreatorOverview(activeSlug, force)
          .then((creatorOv) => {
            if (reqId !== metricsReqIdRef.current) return;
            const unreadMessages = (creatorOv?.threads ?? []).reduce(
              (sum, thr) => sum + (thr.unreadCount || 0),
              0,
            );
            setCounts((prev) => ({ ...prev, unreadMessages }));
          })
          .catch(() => undefined);
      } catch {
        // Keep last known counts if background metrics refresh fails
      }
    },
    [activeSlug, principal?.tenant_id],
  );

  useEffect(() => {
    metricsReqIdRef.current += 1;
    setCounts({
      unfulfilledOrders: 0,
      lowStockCount: 0,
      openTickets: 0,
      unreadMessages: 0,
      totalProducts: 0,
      totalOrders: 0,
      totalCustomers: 0,
      loaded: false,
    });
    void refreshMetrics();
  }, [refreshMetrics]);

  useEffect(() => {
    return onCacheInvalidation("session", () => {
      metricsReqIdRef.current += 1;
      setCounts({
        unfulfilledOrders: 0,
        lowStockCount: 0,
        openTickets: 0,
        unreadMessages: 0,
        totalProducts: 0,
        totalOrders: 0,
        totalCustomers: 0,
        loaded: false,
      });
    });
  }, []);

  useEffect(() => {
    return onCacheInvalidation("storefront", (slug) => {
      if (!slug || slug === activeSlug) {
        void refreshMetrics();
      }
    });
  }, [activeSlug, refreshMetrics]);

  const value = useMemo<ConsoleLiveMetrics>(
    () => ({ ...counts, refreshMetrics }),
    [counts, refreshMetrics],
  );

  return (
    <ConsoleMetricsContext.Provider value={value}>
      {children}
    </ConsoleMetricsContext.Provider>
  );
}

export function useConsoleMetrics(): ConsoleLiveMetrics {
  return useContext(ConsoleMetricsContext);
}
