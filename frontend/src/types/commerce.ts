// [LAYER: UI]

export type PublishState =
  | "draft"
  | "ready_for_review"
  | "published"
  | "scheduled"
  | "unpublished"
  | "archived";

export type CmsRole =
  | "site_owner"
  | "ops_admin"
  | "commerce_manager"
  | "support_agent"
  | "warehouse_operator"
  | "auditor_readonly"
  | "customer_standard"
  | "customer_vip";

export interface PortalUserView {
  user_id: string;
  site_slug?: string;
  email: string;
  name?: string;
  display_name?: string;
  account_kind: "customer" | "staff";
  role: CmsRole;
  customer_id?: string | null;
  permissions: string[];
  active: boolean;
  created_at: string;
}

export interface PortalAuthSession {
  token: string;
  user: PortalUserView;
}

export interface ProductMediaRecord {
  media_id: string;
  url: string;
  alt_text: string;
  role?: "hero" | "gallery" | "thumbnail";
  sort_order: number;
  is_private?: boolean;
}

export interface ProductAttributeRecord {
  code: string;
  value: string;
}

export interface ProductVariantRecord {
  variant_id: string;
  sku: string;
  title: string;
  price_cents: number;
  compare_at_price_cents?: number | null;
  options: Record<string, string>;
  active: boolean;
}

export interface CmsProductRecord {
  product_id: string;
  site_slug: string;
  sku: string;
  slug?: string;
  title: string;
  summary: string;
  description?: string;
  description_html?: string;
  category: string;
  price_cents: number;
  compare_at_price_cents?: number | null;
  currency: string;
  supplier_id?: string | null;
  active: boolean;
  publish_state?: PublishState;
  quality_score?: number;
  media?: ProductMediaRecord[];
  attributes?: ProductAttributeRecord[];
  variants?: ProductVariantRecord[];
  tags?: string[];
  version?: number;
  available_qty?: number;
  created_at: string;
  updated_at?: string;
}

export interface InventoryLevelRecord {
  product_id: string;
  sku: string;
  on_hand: number;
  reserved: number;
  available: number;
  reorder_point: number;
  updated_at: string;
}

export interface CmsOrderItemRecord {
  product_id: string;
  variant_id?: string | null;
  sku: string;
  title: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
}

export interface CmsOrderRecord {
  order_id: string;
  site_slug: string;
  customer_id: string;
  status: string;
  fulfillment_status: string;
  payment_status: string;
  items: CmsOrderItemRecord[];
  subtotal_cents: number;
  discount_cents: number;
  shipping_cents: number;
  tax_cents: number;
  total_cents: number;
  refunded_cents: number;
  currency: string;
  promo_code?: string | null;
  delivery_method?: string | null;
  shipping_address?: {
    label?: string;
    line1?: string;
    line2?: string | null;
    city?: string;
    state?: string | null;
    postal_code?: string;
    country?: string;
    phone?: string | null;
    delivery_instructions?: string | null;
  } | null;
  created_at: string;
  updated_at: string;
}

export interface CmsCustomerRecord {
  customer_id: string;
  site_slug: string;
  email: string;
  name: string;
  phone?: string | null;
  segment: string;
  lifetime_value_cents: number;
  orders_count: number;
  created_at: string;
}

export interface CmsSupplierRecord {
  supplier_id: string;
  site_slug: string;
  name: string;
  contact_email: string;
  lead_time_days: number;
  status: string;
  created_at?: string;
}

export interface CmsPromotionRecord {
  promo_id: string;
  code: string;
  kind: "percent_bps" | "fixed_cents" | "free_shipping";
  value: number;
  min_order_cents: number;
  used_count: number;
  active: boolean;
}

export interface ReturnResolutionRecord {
  resolution_type: "refund" | "store_credit" | "exchange" | string;
  status: "pending" | "processing" | "completed" | "failed" | "cancelled" | string;
  refund_id?: string | null;
  store_credit_entry_id?: string | null;
  exchange_order_id?: string | null;
  resolved_at?: string | null;
  failure_reason?: string | null;
}

export interface CmsRefundRecord {
  refund_id: string;
  order_id: string;
  payment_id: string;
  amount_cents: number;
  reason: string;
  approved_by_user_id: string;
  status: "pending" | "succeeded" | "failed" | "cancelled" | string;
  return_id?: string | null;
  provider_refund_id?: string | null;
  idempotency_key?: string | null;
  failure_reason?: string | null;
  settled_at?: string | null;
  created_at: string;
}

export interface StoreCreditLedgerEntryRecord {
  entry_id: string;
  customer_id: string;
  kind: "issuance" | "redemption" | "reversal" | "adjustment" | string;
  amount_cents: number;
  reason: string;
  return_id?: string | null;
  order_id?: string | null;
  reference_entry_id?: string | null;
  actor_user_id: string;
  created_at: string;
}

export interface StoreCreditBalanceRecord {
  balance_cents: number;
  entries: StoreCreditLedgerEntryRecord[];
}

export interface CmsReturnRecord {
  return_id: string;
  order_id: string;
  customer_id: string;
  reason: string;
  refund_cents: number;
  refund_amount_cents?: number;
  status: string;
  resolution?: ReturnResolutionRecord | null;
  created_at: string;
}

export interface CmsShipmentRecord {
  shipment_id: string;
  order_id: string;
  carrier: string;
  tracking_number: string;
  status: string;
  shipped_at: string;
  tracking_url?: string | null;
  external_delivery_id?: string | null;
  delivery_mode?: string | null;
  courier_name?: string | null;
  courier_eta?: string | null;
  verification_pin?: string | null;
  proof_of_delivery_url?: string | null;
}

export interface TicketMessageRecord {
  message_id: string;
  sender_id?: string;
  author_user_id?: string;
  sender_role?: string;
  author_role?: string;
  sender_name?: string;
  author_name?: string;
  body: string;
  is_internal?: boolean;
  created_at: string;
}

export interface CmsTicketRecord {
  ticket_id: string;
  customer_id: string;
  order_id?: string | null;
  chat_thread_id?: string | null;
  assignee_user_id?: string | null;
  subject: string;
  priority: "low" | "normal" | "high" | "urgent" | string;
  status: "open" | "in_progress" | "waiting_customer" | "resolved" | "closed" | string;
  messages: TicketMessageRecord[];
  created_at: string;
  updated_at: string;
}

export interface CmsChatMessageRecord {
  id: string;
  thread_id: string;
  sender_role: "visitor" | "owner";
  sender_name: string;
  body: string;
  is_internal: boolean;
  created_at: string;
}

export interface CmsChatThreadRecord {
  thread_id: string;
  tenant_id?: string | null;
  app_id: string;
  slug: string;
  visitor_name: string;
  visitor_email?: string | null;
  visitor_locale?: string | null;
  source_page?: string | null;
  topic?: string | null;
  visited_pages?: string[];
  tags?: string[];
  status: "open" | "resolved" | string;
  last_message_preview: string;
  unread_owner_count: number;
  unread_visitor_count: number;
  csat_rating?: number | null;
  csat_comment?: string | null;
  customer_id?: string | null;
  order_id?: string | null;
  linked_ticket_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface OpsOverviewSnapshot {
  site_slug: string;
  products: CmsProductRecord[];
  inventory: InventoryLevelRecord[];
  orders: CmsOrderRecord[];
  customers: CmsCustomerRecord[];
  suppliers?: CmsSupplierRecord[];
  promotions?: CmsPromotionRecord[];
  returns?: CmsReturnRecord[];
  refunds?: CmsRefundRecord[];
  shipments?: CmsShipmentRecord[];
  tickets?: CmsTicketRecord[];
  users?: PortalUserView[];
}

export interface CartItemRecord {
  product_id: string;
  variant_id?: string | null;
  sku: string;
  title: string;
  quantity: number;
  unit_price_cents: number;
  line_total_cents: number;
}

export interface CartStateRecord {
  cart_id: string;
  version?: number;
  site_slug: string;
  items: CartItemRecord[];
  subtotal_cents: number;
  discount_cents: number;
  shipping_cents: number;
  tax_cents: number;
  total_cents: number;
  promo_code?: string | null;
  currency: string;
}

export interface CartRevalidationReport {
  overall_status: string;
  lines?: Array<Record<string, unknown>>;
  validated_at?: string;
  quote_id?: string | null;
  quote_expires_at?: string | null;
}

export interface CustomerReturnSummaryRecord {
  return_id: string;
  status: string;
  resolution_type?: string;
  resolution_status?: string;
  exchange_order_id?: string | null;
  reason: string;
  refund_amount_cents: number;
  items?: {
    product_id: string;
    quantity: number;
    variant_id?: string;
  }[];
  created_at: string;
  updated_at: string;
}

export interface CustomerTicketSummaryRecord {
  ticket_id: string;
  subject: string;
  status: string;
  priority: string;
  message_count: number;
  updated_at: string;
}

export interface CustomerOrderSummaryRecord {
  order_id: string;
  status: string;
  fulfillment_status: string;
  payment_status: string;
  total_cents: number;
  refunded_cents: number;
  items: CmsOrderItemRecord[];
  shipments: {
    shipment_id: string;
    carrier: string;
    tracking_number: string;
    status: string;
    shipped_at: string;
    tracking_url?: string | null;
    external_delivery_id?: string | null;
    delivery_mode?: string | null;
    courier_name?: string | null;
    courier_eta?: string | null;
    verification_pin?: string | null;
    proof_of_delivery_url?: string | null;
    events?: {
      event_id: string;
      status: string;
      detail: string;
      occurred_at: string;
    }[];
  }[];
  returns_count: number;
  latest_return_status?: string;
  tracking_token?: string;
  can_reorder: boolean;
  can_request_return: boolean;
  can_cancel?: boolean;
  can_edit_shipping?: boolean;
  created_at: string;
  updated_at: string;
}

export interface PublicOrderStatusRecord {
  order_id: string;
  status: string;
  fulfillment_status: string;
  payment_status: string;
  refunded_cents: number;
  delivery_method?: string | null;
  local_delivery_live?: {
    stops_ahead: number;
    stop_sequence: number;
    total_stops: number;
    driver_name?: string | null;
    stop_status: string;
    estimated_arrival_at?: string | null;
  } | null;
  items: CmsOrderItemRecord[];
  subtotal_cents: number;
  discount_cents: number;
  shipping_cents: number;
  tax_cents: number;
  total_cents: number;
  tracking_token?: string;
  steps: {
    key: string;
    label: string;
    state: "completed" | "current" | "upcoming" | "issue";
    detail: string;
    timestamp?: string;
  }[];
  shipments: {
    shipment_id: string;
    carrier: string;
    tracking_number: string;
    status: string;
    shipped_at: string;
    tracking_url?: string | null;
    external_delivery_id?: string | null;
    delivery_mode?: string | null;
    courier_name?: string | null;
    courier_eta?: string | null;
    verification_pin?: string | null;
    proof_of_delivery_url?: string | null;
    events?: {
      event_id: string;
      status: string;
      detail: string;
      occurred_at: string;
    }[];
  }[];
  returns_count?: number;
  latest_return_status?: string;
  returns?: CustomerReturnSummaryRecord[];
  tickets?: CustomerTicketSummaryRecord[];
  can_reorder: boolean;
  can_request_return?: boolean;
  can_cancel?: boolean;
  can_edit_shipping?: boolean;
  shipping_address?: {
    line1: string;
    line2?: string | null;
    city: string;
    state?: string | null;
    postal_code: string;
    country: string;
    phone?: string | null;
    delivery_instructions?: string | null;
  } | null;
  created_at: string;
}
