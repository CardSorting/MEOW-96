// [LAYER: UI]
import {
  BarChart3,
  BookOpen,
  Boxes,
  Cpu,
  CreditCard,
  Film,
  FolderKanban,
  Globe,
  KeyRound,
  LayoutDashboard,
  Link2,
  MessageSquare,
  Scissors,
  Send,
  ShieldAlert,
  ShoppingBag,
  Store,
  Tag,
  Truck,
  Users,
} from "lucide-react";
import { ROUTES } from "@/lib/routes";

interface BreakdownOption {
  label: string;
  description: string;
  to: string;
  icon: typeof LayoutDashboard;
}

interface SectionBreakdown {
  title: string;
  subtitle: string;
  options: BreakdownOption[];
}

export const DEFAULT_BREAKDOWN: SectionBreakdown = {
  title: "Console Options",
  subtitle: "Navigate store workflows, catalog tools, and channel settings.",
  options: [
    {
      label: "Store Overview",
      description: "Health checklist, revenue KPIs, and recent orders",
      to: ROUTES.consoleOverview,
      icon: LayoutDashboard,
    },
    {
      label: "Products & Catalog",
      description: "Manage SKUs, pricing, and inventory levels",
      to: ROUTES.consoleProducts,
      icon: Boxes,
    },
    {
      label: "Orders & Fulfillment",
      description: "Track shipments, payments, and customer orders",
      to: ROUTES.consoleOrders,
      icon: ShoppingBag,
    },
    {
      label: "Storefront Settings",
      description: "Manage branding, modules, and domain",
      to: ROUTES.consoleStorefront,
      icon: Store,
    },
  ],
};

export const SECTION_BREAKDOWNS: Record<string, SectionBreakdown> = {
  [ROUTES.consoleOverview]: {
    title: "Overview Breakdown",
    subtitle: "Launch checklist, store health, and core daily operations.",
    options: [
      {
        label: "Analytics & Revenue",
        description: "Sales trends, conversion, and CSV exports",
        to: ROUTES.consoleAnalytics,
        icon: BarChart3,
      },
      {
        label: "Catalog & Inventory",
        description: "Add products, check low-stock alerts",
        to: ROUTES.consoleProducts,
        icon: Boxes,
      },
      {
        label: "Orders & Fulfillment",
        description: "Process pending orders and shipments",
        to: ROUTES.consoleOrders,
        icon: ShoppingBag,
      },
      {
        label: "Billing & Payouts",
        description: "Stripe Connect onboarding and plan tier",
        to: ROUTES.consoleBilling,
        icon: CreditCard,
      },
    ],
  },
  [ROUTES.consoleAnalytics]: {
    title: "Analytics Breakdown",
    subtitle: "Inspect revenue, order volume, and traffic sources.",
    options: [
      {
        label: "Overview KPIs",
        description: "High-level store health and checklist",
        to: ROUTES.consoleOverview,
        icon: LayoutDashboard,
      },
      {
        label: "Order Ledger",
        description: "Drill down into individual transactions",
        to: ROUTES.consoleOrders,
        icon: ShoppingBag,
      },
      {
        label: "Short Link Clicks",
        description: "Track UTM campaigns and QR redirects",
        to: ROUTES.consoleLinks,
        icon: Scissors,
      },
      {
        label: "Payout Statements",
        description: "Review settled payouts and fees",
        to: ROUTES.consoleBilling,
        icon: CreditCard,
      },
    ],
  },
  [ROUTES.consoleProducts]: {
    title: "Catalog Breakdown",
    subtitle: "Organize physical merch, digital goods, and fulfillment.",
    options: [
      {
        label: "Add New Product",
        description: "Open the guided product listing builder",
        to: ROUTES.consoleProductNew,
        icon: Boxes,
      },
      {
        label: "Collections & Bundles",
        description: "Group products into curated storefront sets",
        to: ROUTES.consoleCollections,
        icon: FolderKanban,
      },
      {
        label: "Digital & Micro-Apps",
        description: "Sell downloadable files and interactive apps",
        to: ROUTES.consoleDigital,
        icon: Cpu,
      },
      {
        label: "Ebooks & Zines",
        description: "Publish books, comics, and artbooks",
        to: ROUTES.consoleEbooks,
        icon: BookOpen,
      },
      {
        label: "Suppliers & Vendors",
        description: "Manage print-on-demand and logistics",
        to: ROUTES.consoleSuppliers,
        icon: Truck,
      },
      {
        label: "Discount Codes",
        description: "Create promo codes and launch offers",
        to: ROUTES.consoleSettingsSection("discounts"),
        icon: Tag,
      },
    ],
  },
  [ROUTES.consoleProductNew]: {
    title: "Listing Builder Guide",
    subtitle: "Tips for high-converting product pages (Shopify & Etsy style).",
    options: [
      {
        label: "All Catalog Products",
        description: "Return to your full product inventory table",
        to: ROUTES.consoleProducts,
        icon: Boxes,
      },
      {
        label: "Collections & Bundles",
        description: "Organize products into curated categories",
        to: ROUTES.consoleCollections,
        icon: FolderKanban,
      },
      {
        label: "Suppliers & Vendors",
        description: "Connect print-on-demand or fulfillment partners",
        to: ROUTES.consoleSuppliers,
        icon: Truck,
      },
      {
        label: "Discount & Promo Codes",
        description: "Set up launch coupons and sale rules",
        to: ROUTES.consoleSettingsSection("discounts"),
        icon: Tag,
      },
    ],
  },
  [ROUTES.consoleCollections]: {
    title: "Collections Breakdown",
    subtitle: "Curate categories and feature them on your storefront.",
    options: [
      {
        label: "All Products",
        description: "Edit SKUs, variants, and stock counts",
        to: ROUTES.consoleProducts,
        icon: Boxes,
      },
      {
        label: "Storefront Merchandising",
        description: "Arrange featured collections on home",
        to: ROUTES.consoleStorefront,
        icon: Store,
      },
      {
        label: "Digital Catalog",
        description: "Manage downloadable assets and apps",
        to: ROUTES.consoleDigital,
        icon: Cpu,
      },
    ],
  },
  [ROUTES.consoleOrders]: {
    title: "Orders Breakdown",
    subtitle: "Manage fulfillment, buyer support, and vendor routing.",
    options: [
      {
        label: "Customers & CRM",
        description: "View buyer profiles and lifetime spend",
        to: ROUTES.consoleCustomers,
        icon: Users,
      },
      {
        label: "Support Tickets",
        description: "Resolve shipping or refund inquiries",
        to: ROUTES.consoleSupport,
        icon: MessageSquare,
      },
      {
        label: "Suppliers & Logistics",
        description: "Coordinate vendor fulfillment batches",
        to: ROUTES.consoleSuppliers,
        icon: Truck,
      },
      {
        label: "Revenue Analytics",
        description: "Track order totals and conversion",
        to: ROUTES.consoleAnalytics,
        icon: BarChart3,
      },
    ],
  },
  [ROUTES.consoleCustomers]: {
    title: "Customers Breakdown",
    subtitle: "Engage buyers, patrons, and community members.",
    options: [
      {
        label: "Add Customer",
        description: "Create a full CRM profile",
        to: ROUTES.consoleCustomerNew,
        icon: Users,
      },
      {
        label: "Order History",
        description: "Inspect recent purchases and status",
        to: ROUTES.consoleOrders,
        icon: ShoppingBag,
      },
      {
        label: "Direct Messages",
        description: "Message buyers, memberships, and PPV offers",
        to: ROUTES.consoleMessages,
        icon: Send,
      },
      {
        label: "Support Inbox",
        description: "Handle customer service tickets",
        to: ROUTES.consoleSupport,
        icon: MessageSquare,
      },
    ],
  },
  [ROUTES.consoleSuppliers]: {
    title: "Suppliers Breakdown",
    subtitle: "Vendor connections, inventory sync, and fulfillment.",
    options: [
      {
        label: "Product Inventory",
        description: "Review SKUs linked to suppliers",
        to: ROUTES.consoleProducts,
        icon: Boxes,
      },
      {
        label: "Order Queue",
        description: "Track orders awaiting fulfillment",
        to: ROUTES.consoleOrders,
        icon: ShoppingBag,
      },
      {
        label: "Compliance & Safety",
        description: "Verify vendor and product policies",
        to: ROUTES.consoleCompliance,
        icon: ShieldAlert,
      },
    ],
  },
  [ROUTES.consoleBio]: {
    title: "Link in Bio Breakdown",
    subtitle: "Optimize your social profile hub and traffic funnels.",
    options: [
      {
        label: "Short Links & QR",
        description: "Create tracked redirects and UTM links",
        to: ROUTES.consoleLinks,
        icon: Scissors,
      },
      {
        label: "Messages & Memberships",
        description: "Connect bio visitors to memberships and buyer chat",
        to: ROUTES.consoleMessages,
        icon: Send,
      },
    ],
  },
  [ROUTES.consoleLinks]: {
    title: "Short Links Breakdown",
    subtitle: "Campaign redirects, QR sharing, and click attribution.",
    options: [
      {
        label: "Link in Bio Hub",
        description: "Pin top links on your bio page",
        to: ROUTES.consoleBio,
        icon: Link2,
      },
      {
        label: "Traffic Analytics",
        description: "Measure campaign revenue impact",
        to: ROUTES.consoleAnalytics,
        icon: BarChart3,
      },
      {
        label: "Promotions & Discounts",
        description: "Pair links with promo codes",
        to: ROUTES.consoleSettingsSection("discounts"),
        icon: Tag,
      },
    ],
  },
  [ROUTES.consoleMessages]: {
    title: "Messages & Memberships Breakdown",
    subtitle: "Manage buyer DMs, recurring membership tiers, tips, and outreach.",
    options: [
      {
        label: "Customers & Patrons",
        description: "Look up buyer profiles and orders",
        to: ROUTES.consoleCustomers,
        icon: Users,
      },
      {
        label: "Support Tickets",
        description: "Escalate order issues to support",
        to: ROUTES.consoleSupport,
        icon: MessageSquare,
      },
      {
        label: "Compliance & Policies",
        description: "Manage DM access rules and safety gates",
        to: ROUTES.consoleCompliance,
        icon: ShieldAlert,
      },
    ],
  },
  [ROUTES.consoleDigital]: {
    title: "Digital Assets Breakdown",
    subtitle: "Deliver downloadable files, templates, and digital bundles automatically after checkout.",
    options: [
      {
        label: "Micro-App Store",
        description: "Publish GitHub-synced interactive apps",
        to: ROUTES.consoleMicroapps,
        icon: Cpu,
      },
      {
        label: "Ebooks & Zines",
        description: "Manage EPUB/PDF publications",
        to: ROUTES.consoleEbooks,
        icon: BookOpen,
      },
      {
        label: "Media Studio",
        description: "Host streaming audio and video",
        to: ROUTES.consoleMedia,
        icon: Film,
      },
      {
        label: "Physical & Merch",
        description: "Manage standard catalog products",
        to: ROUTES.consoleProducts,
        icon: Boxes,
      },
    ],
  },
  [ROUTES.consoleMicroapps]: {
    title: "Micro-App Store Breakdown",
    subtitle: "Connect GitHub repositories and run interactive apps in isolated sandboxes.",
    options: [
      {
        label: "Digital Assets",
        description: "Upload downloadable files for products",
        to: ROUTES.consoleDigital,
        icon: Cpu,
      },
      {
        label: "Media Studio",
        description: "Host streaming audio and video",
        to: ROUTES.consoleMedia,
        icon: Film,
      },
      {
        label: "Physical & Merch",
        description: "Manage standard catalog products",
        to: ROUTES.consoleProducts,
        icon: Boxes,
      },
      {
        label: "Developer API Keys",
        description: "Configure scoped tokens & webhooks",
        to: ROUTES.consoleSettingsSection("developers"),
        icon: KeyRound,
      },
    ],
  },
  [ROUTES.consoleEbooks]: {
    title: "Ebooks Breakdown",
    subtitle: "Publish books, comics, artbooks, and reader previews.",
    options: [
      {
        label: "Digital & Micro-Apps",
        description: "Bundle interactive apps or downloads",
        to: ROUTES.consoleDigital,
        icon: Cpu,
      },
      {
        label: "Media Studio",
        description: "Pair audiobooks or companion video",
        to: ROUTES.consoleMedia,
        icon: Film,
      },
      {
        label: "Collections",
        description: "Group series into storefront sets",
        to: ROUTES.consoleCollections,
        icon: FolderKanban,
      },
    ],
  },
  [ROUTES.consoleMedia]: {
    title: "Media Studio Breakdown",
    subtitle: "Manage your store tracks, videos, albums, and playlists.",
    options: [
      {
        label: "Digital & Apps",
        description: "Sell downloadable media packs",
        to: ROUTES.consoleDigital,
        icon: Cpu,
      },
      {
        label: "Storefront Visibility",
        description: "Toggle media showcase on storefront",
        to: ROUTES.consoleStorefront,
        icon: Store,
      },
    ],
  },
  [ROUTES.consoleStorefront]: {
    title: "Storefront Breakdown",
    subtitle: "Configure your brand identity, domain, modules, and public pages.",
    options: [
      {
        label: "Collections",
        description: "Curate featured catalog groups",
        to: ROUTES.consoleCollections,
        icon: FolderKanban,
      },
      {
        label: "Link in Bio",
        description: "Customize your mobile bio landing",
        to: ROUTES.consoleBio,
        icon: Link2,
      },
      {
        label: "Compliance & Policies",
        description: "Update terms, age gates, and DMCA",
        to: ROUTES.consoleCompliance,
        icon: ShieldAlert,
      },
      {
        label: "Languages & Locales",
        description: "Configure storefront translations",
        to: ROUTES.consoleSettingsSection("languages"),
        icon: Globe,
      },
    ],
  },
  [ROUTES.consoleSupport]: {
    title: "Support Breakdown",
    subtitle: "Resolve customer tickets and order inquiries.",
    options: [
      {
        label: "Orders & Refunds",
        description: "Inspect order details and tracking",
        to: ROUTES.consoleOrders,
        icon: ShoppingBag,
      },
      {
        label: "Direct Messages",
        description: "Reply to fan and buyer DMs",
        to: ROUTES.consoleMessages,
        icon: Send,
      },
      {
        label: "Compliance Reports",
        description: "Review trust and safety flags",
        to: ROUTES.consoleCompliance,
        icon: ShieldAlert,
      },
    ],
  },
  [ROUTES.consoleCompliance]: {
    title: "Compliance Breakdown",
    subtitle: "DMCA, trust & safety policies, and audit logs.",
    options: [
      {
        label: "Storefront Policies",
        description: "Edit public store policy pages",
        to: ROUTES.consoleStorefront,
        icon: Store,
      },
      {
        label: "Support Queue",
        description: "Check buyer disputes and tickets",
        to: ROUTES.consoleSupport,
        icon: MessageSquare,
      },
      {
        label: "Team & Access",
        description: "Review staff roles and sessions",
        to: ROUTES.consoleSettingsSection("team"),
        icon: Users,
      },
    ],
  },
  [ROUTES.consoleBilling]: {
    title: "Billing & Payouts Breakdown",
    subtitle: "Activate bank payouts, manage plans, and inspect fees.",
    options: [
      {
        label: "Stripe Connect Payouts",
        description: "Verify bank account, verification checks & Express access",
        to: ROUTES.consoleBillingSection("payouts"),
        icon: CreditCard,
      },
      {
        label: "Crypto Payouts (NOWPayments)",
        description: "Link a crypto wallet & accept 350+ coins without Stripe",
        to: ROUTES.consoleBillingCrypto,
        icon: CreditCard,
      },
      {
        label: "Plans & Quotas",
        description: "Compare platform fee rates, store limits & upgrade",
        to: ROUTES.consoleBillingSection("plans"),
        icon: Store,
      },
      {
        label: "Fee Schedule & Invoices",
        description: "Billing statements, commercial fee rates & settlement",
        to: ROUTES.consoleBillingSection("invoices"),
        icon: Tag,
      },
      {
        label: "Revenue Analytics",
        description: "Track gross sales and order volume",
        to: ROUTES.consoleAnalytics,
        icon: BarChart3,
      },
    ],
  },
  [ROUTES.consoleSettings]: {
    title: "Settings Breakdown",
    subtitle: "Jump directly to store configuration tabs.",
    options: [
      {
        label: "General & Store Profile",
        description: "Store name, metadata, and defaults",
        to: ROUTES.consoleSettings,
        icon: Store,
      },
      {
        label: "Team & Access",
        description: "Invite staff and manage permissions",
        to: ROUTES.consoleSettingsSection("team"),
        icon: Users,
      },
      {
        label: "Discounts & Promos",
        description: "Create coupon codes and campaigns",
        to: ROUTES.consoleSettingsSection("discounts"),
        icon: Tag,
      },
      {
        label: "Languages & Locales",
        description: "Manage multi-language packs",
        to: ROUTES.consoleSettingsSection("languages"),
        icon: Globe,
      },
      {
        label: "Apps & Automations",
        description: "Scoped API tokens and developer keys",
        to: ROUTES.consoleSettingsSection("developers"),
        icon: KeyRound,
      },
    ],
  },
};
