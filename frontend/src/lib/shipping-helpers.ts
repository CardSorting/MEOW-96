// [LAYER: UI]
import { sanitizeCsvCell } from "./format.ts";
import type { CmsCustomerRecord, CmsOrderRecord } from "../types/galx.ts";

/**
 * Exports unfulfilled (or selected) orders formatted for Pirate Ship, Shippo,
 * and EasyPost bulk CSV import so merchants can purchase labels on their own
 * carrier accounts with zero platform spend or label-fraud exposure.
 */
export function buildPirateShipOrdersCsv(
  orders: CmsOrderRecord[],
  customerMap: Map<string, CmsCustomerRecord>,
): string {
  const header = [
    "Order ID",
    "Recipient Name",
    "Email",
    "Address Line 1",
    "City",
    "Postal Code",
    "Country",
    "Items",
    "Total Qty",
    "Order Total",
    "Currency",
    "Created At",
  ];

  const rows = orders.map((order) => {
    const cust = customerMap.get(order.customer_id);
    const addr = order.shipping_address;
    const totalQty = order.items.reduce((sum, item) => sum + item.quantity, 0);
    const itemsSummary = order.items
      .map((item) => `${item.quantity}x ${item.title} (${item.sku})`)
      .join("; ");
    const recipientName =
      cust?.name?.trim() || addr?.label?.trim() || "Customer";
    return [
      order.order_id,
      recipientName,
      cust?.email ?? "",
      addr?.line1 ?? "",
      addr?.city ?? "",
      addr?.postal_code ?? "",
      addr?.country ?? "US",
      itemsSummary,
      totalQty,
      (order.total_cents / 100).toFixed(2),
      order.currency || "USD",
      order.created_at,
    ]
      .map(sanitizeCsvCell)
      .join(",");
  });

  return [header.map(sanitizeCsvCell).join(","), ...rows].join("\r\n");
}

export function downloadCsvFile(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
