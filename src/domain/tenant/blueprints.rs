// [LAYER: DOMAIN]
//! Declarative Vertical Commerce Blueprints (`meow96-blueprint.v1`, 0% I/O).
//! Supersedes WordPress Playground Blueprints with mathematically conserved inventory seeds,
//! exact integer pricing, starter promotions, and recommended deployment topologies.

use std::sync::OnceLock;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::catalog::{Product, ProductVariant};
use crate::domain::money::{CurrencyCode, TaxClass};
use crate::domain::promotion::{Promotion, PromotionRule};
use crate::domain::tenant::DeploymentMode;

pub const BLUEPRINT_SCHEMA_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BlueprintVariantSeed {
    pub variant_id: String,
    pub sku: String,
    pub label: String,
    pub price_minor: i64,
    pub initial_stock: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BlueprintProductSeed {
    pub product_id: String,
    pub sku: String,
    pub title: String,
    pub description: String,
    pub base_price_minor: i64,
    pub is_digital: bool,
    pub track_inventory: bool,
    pub initial_stock: i64,
    pub variants: Vec<BlueprintVariantSeed>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BlueprintPromoSeed {
    pub code: String,
    pub discount_bps: Option<i64>,
    pub fixed_off_minor: Option<i64>,
    pub min_subtotal_minor: i64,
    pub max_uses_per_customer: u32,
}

/// Complete declarative vertical starter blueprint (`meow96-blueprint.v1`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CommerceBlueprint {
    pub schema_version: u32,
    pub blueprint_id: String,
    pub name: String,
    pub vertical: String,
    pub tagline: String,
    pub recommended_mode: DeploymentMode,
    pub recommended_extensions: Vec<String>,
    pub default_currency: String,
    pub products: Vec<BlueprintProductSeed>,
    pub promotions: Vec<BlueprintPromoSeed>,
}

/// Verification receipt returned when a vertical blueprint is applied to a store.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ApplyBlueprintOutcome {
    pub blueprint_id: String,
    pub blueprint_name: String,
    pub tenant_id: String,
    pub store_slug: String,
    pub products_seeded: usize,
    pub stock_buckets_seeded: usize,
    pub total_units_seeded: i64,
    pub promotions_seeded: usize,
    pub inventory_conservation_healthy: bool,
}

static BLUEPRINTS_CACHE: OnceLock<Vec<CommerceBlueprint>> = OnceLock::new();

/// Returns a static reference to the 6 canonical vertical blueprints (initialized once).
pub fn catalog_commerce_blueprints_ref() -> &'static [CommerceBlueprint] {
    BLUEPRINTS_CACHE.get_or_init(|| {
        vec![
            bp_artisan_coffee_roaster(),
            bp_flash_drop_streetwear(),
            bp_tcg_collectibles_vault(),
            bp_indie_digital_arcade(),
            bp_neighborhood_bakery_local(),
            bp_sovereign_creator_marketplace(),
        ]
    })
}

/// Returns the canonical library of 6 production-grade vertical commerce blueprints.
pub fn catalog_commerce_blueprints() -> Vec<CommerceBlueprint> {
    catalog_commerce_blueprints_ref().to_vec()
}

fn bp_artisan_coffee_roaster() -> CommerceBlueprint {
    CommerceBlueprint {
        schema_version: BLUEPRINT_SCHEMA_VERSION,
        blueprint_id: "artisan-coffee-roaster".to_string(),
        name: "Artisan Coffee Roaster".to_string(),
        vertical: "Physical Goods & Subscriptions".to_string(),
        tagline: "Single-origin bags, grind variants, pour-over hardware, and repeat-buyer promos."
            .to_string(),
        recommended_mode: DeploymentMode::SingleTenant,
        recommended_extensions: vec![
            "meow96-linktree-nfc".to_string(),
            "meow96-theme-tokens".to_string(),
        ],
        default_currency: "USD".to_string(),
        products: vec![
            BlueprintProductSeed {
                product_id: "bp_roast_yuzu".to_string(),
                sku: "ROAST-YUZU".to_string(),
                title: "Yuzu Bloom Washed Espresso".to_string(),
                description: "Light-medium roast with citrus aromatics; roasted to order."
                    .to_string(),
                base_price_minor: 2200,
                is_digital: false,
                track_inventory: true,
                initial_stock: 0,
                variants: vec![
                    BlueprintVariantSeed {
                        variant_id: "v_whole_250g".to_string(),
                        sku: "ROAST-YUZU-250W".to_string(),
                        label: "250g Whole Bean".to_string(),
                        price_minor: 2200,
                        initial_stock: 40,
                    },
                    BlueprintVariantSeed {
                        variant_id: "v_espresso_1kg".to_string(),
                        sku: "ROAST-YUZU-1KGE".to_string(),
                        label: "1kg Espresso Grind".to_string(),
                        price_minor: 6800,
                        initial_stock: 15,
                    },
                ],
            },
            BlueprintProductSeed {
                product_id: "bp_ceramic_dripper".to_string(),
                sku: "HW-DRIPPER-01".to_string(),
                title: "Creme Ribbed Ceramic Dripper".to_string(),
                description: "Hand-glazed V60-compatible studio ceramic pour-over cone."
                    .to_string(),
                base_price_minor: 4800,
                is_digital: false,
                track_inventory: true,
                initial_stock: 25,
                variants: Vec::new(),
            },
        ],
        promotions: vec![BlueprintPromoSeed {
            code: "FIRSTBREW10".to_string(),
            discount_bps: Some(1_000),
            fixed_off_minor: None,
            min_subtotal_minor: 2000,
            max_uses_per_customer: 1,
        }],
    }
}

fn bp_flash_drop_streetwear() -> CommerceBlueprint {
    CommerceBlueprint {
        schema_version: BLUEPRINT_SCHEMA_VERSION,
        blueprint_id: "flash-drop-streetwear".to_string(),
        name: "Flash-Drop Streetwear Studio".to_string(),
        vertical: "Limited Drops & High Contention".to_string(),
        tagline:
            "Numbered capsule drops backed by 64-stripe zero-oversell inventory and ExpressSettling."
                .to_string(),
        recommended_mode: DeploymentMode::SingleTenant,
        recommended_extensions: vec![
            "meow96-linktree-nfc".to_string(),
            "meow96-signed-webhooks".to_string(),
        ],
        default_currency: "USD".to_string(),
        products: vec![
            BlueprintProductSeed {
                product_id: "bp_drop_hoodie".to_string(),
                sku: "DROP96-HOODIE".to_string(),
                title: "Heavyweight 520gsm Studio Hoodie (Drop 01)".to_string(),
                description:
                    "Limited batch of 30 units with woven serial label; zero oversell guaranteed."
                        .to_string(),
                base_price_minor: 14500,
                is_digital: false,
                track_inventory: true,
                initial_stock: 0,
                variants: vec![
                    BlueprintVariantSeed {
                        variant_id: "v_size_m".to_string(),
                        sku: "DROP96-HOODIE-M".to_string(),
                        label: "Medium (10 units)".to_string(),
                        price_minor: 14500,
                        initial_stock: 10,
                    },
                    BlueprintVariantSeed {
                        variant_id: "v_size_l".to_string(),
                        sku: "DROP96-HOODIE-L".to_string(),
                        label: "Large (12 units)".to_string(),
                        price_minor: 14500,
                        initial_stock: 12,
                    },
                    BlueprintVariantSeed {
                        variant_id: "v_size_xl".to_string(),
                        sku: "DROP96-HOODIE-XL".to_string(),
                        label: "X-Large (8 units)".to_string(),
                        price_minor: 14500,
                        initial_stock: 8,
                    },
                ],
            },
            BlueprintProductSeed {
                product_id: "bp_drop_tote".to_string(),
                sku: "DROP96-TOTE".to_string(),
                title: "Tangerine Canvas Record Tote".to_string(),
                description: "16oz Japanese cotton duck tote sized for 12-inch vinyl sleeves."
                    .to_string(),
                base_price_minor: 3800,
                is_digital: false,
                track_inventory: true,
                initial_stock: 50,
                variants: Vec::new(),
            },
        ],
        promotions: vec![BlueprintPromoSeed {
            code: "DROPACCESS15".to_string(),
            discount_bps: None,
            fixed_off_minor: Some(1500),
            min_subtotal_minor: 10000,
            max_uses_per_customer: 1,
        }],
    }
}

fn bp_tcg_collectibles_vault() -> CommerceBlueprint {
    CommerceBlueprint {
        schema_version: BLUEPRINT_SCHEMA_VERSION,
        blueprint_id: "tcg-collectibles-vault".to_string(),
        name: "TCG & Graded Collectibles Vault".to_string(),
        vertical: "Collectibles & High-SKU Retail".to_string(),
        tagline:
            "1-of-1 graded slabs, sealed booster boxes, and strict single-unit inventory conservation."
                .to_string(),
        recommended_mode: DeploymentMode::SingleTenant,
        recommended_extensions: vec![
            "meow96-theme-tokens".to_string(),
            "meow96-signed-webhooks".to_string(),
        ],
        default_currency: "USD".to_string(),
        products: vec![
            BlueprintProductSeed {
                product_id: "bp_tcg_slab_01".to_string(),
                sku: "SLAB-PSA10-001".to_string(),
                title: "Holo First-Edition Promo (PSA 10 Gem Mint)".to_string(),
                description:
                    "Unique 1-of-1 authenticated slab — atomic lock prevents double-purchase."
                        .to_string(),
                base_price_minor: 42000,
                is_digital: false,
                track_inventory: true,
                initial_stock: 1,
                variants: Vec::new(),
            },
            BlueprintProductSeed {
                product_id: "bp_tcg_booster".to_string(),
                sku: "BOX-SET04-SEALED".to_string(),
                title: "Series 04 Sealed Collector Booster Box (36 Packs)".to_string(),
                description: "Factory-sealed collector display box with tamper-evident wrap."
                    .to_string(),
                base_price_minor: 12900,
                is_digital: false,
                track_inventory: true,
                initial_stock: 18,
                variants: Vec::new(),
            },
        ],
        promotions: vec![BlueprintPromoSeed {
            code: "VAULT5".to_string(),
            discount_bps: Some(500),
            fixed_off_minor: None,
            min_subtotal_minor: 10000,
            max_uses_per_customer: 2,
        }],
    }
}

fn bp_indie_digital_arcade() -> CommerceBlueprint {
    CommerceBlueprint {
        schema_version: BLUEPRINT_SCHEMA_VERSION,
        blueprint_id: "indie-digital-arcade".to_string(),
        name: "Indie Digital Studio & WASM Arcade".to_string(),
        vertical: "Digital Downloads, Music & Micro-Apps".to_string(),
        tagline:
            "Instant digital entitlements, lossless soundtrack packs, and quarantined browser micro-apps."
                .to_string(),
        recommended_mode: DeploymentMode::SingleTenant,
        recommended_extensions: vec![
            "meow96-micro-apps".to_string(),
            "meow96-music-streaming".to_string(),
            "meow96-paid-dms".to_string(),
        ],
        default_currency: "USD".to_string(),
        products: vec![
            BlueprintProductSeed {
                product_id: "bp_dig_synth_pack".to_string(),
                sku: "DIG-SYNTH-OST".to_string(),
                title: "Neko Synth 96 — Complete Game + Lossless OST".to_string(),
                description:
                    "DRM-free desktop builds plus 24-bit FLAC soundtrack unlocked on settlement."
                        .to_string(),
                base_price_minor: 1900,
                is_digital: true,
                track_inventory: false,
                initial_stock: 0,
                variants: Vec::new(),
            },
            BlueprintProductSeed {
                product_id: "bp_dig_zine".to_string(),
                sku: "DIG-ARTBOOK-PDF".to_string(),
                title: "Making of MEOW96 — 120-Page Concept Art Zine (PDF/EPUB)".to_string(),
                description: "High-resolution digital monograph with instant entitlement download."
                    .to_string(),
                base_price_minor: 1400,
                is_digital: true,
                track_inventory: false,
                initial_stock: 0,
                variants: Vec::new(),
            },
        ],
        promotions: vec![BlueprintPromoSeed {
            code: "INDIEBUNDLE20".to_string(),
            discount_bps: Some(2_000),
            fixed_off_minor: None,
            min_subtotal_minor: 2500,
            max_uses_per_customer: 2,
        }],
    }
}

fn bp_neighborhood_bakery_local() -> CommerceBlueprint {
    CommerceBlueprint {
        schema_version: BLUEPRINT_SCHEMA_VERSION,
        blueprint_id: "neighborhood-bakery-local".to_string(),
        name: "Neighborhood Bakery & Local Delivery".to_string(),
        vertical: "Local Pickup & Self-Delivery Routes".to_string(),
        tagline:
            "Daily small-batch bake drops paired with BOPIS counter pickup and 2-Opt driver routes."
                .to_string(),
        recommended_mode: DeploymentMode::SingleTenant,
        recommended_extensions: vec![
            "meow96-linktree-nfc".to_string(),
            "meow96-theme-tokens".to_string(),
        ],
        default_currency: "USD".to_string(),
        products: vec![
            BlueprintProductSeed {
                product_id: "bp_bakery_box".to_string(),
                sku: "BAKE-MORNING-6".to_string(),
                title: "Morning Croissant & Cardamom Bun Box (6 pcs)".to_string(),
                description: "Baked at 5 AM for same-day pickup or neighborhood driver delivery."
                    .to_string(),
                base_price_minor: 2800,
                is_digital: false,
                track_inventory: true,
                initial_stock: 30,
                variants: Vec::new(),
            },
            BlueprintProductSeed {
                product_id: "bp_bakery_sourdough".to_string(),
                sku: "BAKE-COUNTRY-LOAF".to_string(),
                title: "36-Hour Fermented Country Sourdough Loaf".to_string(),
                description: "Stone-milled heritage wheat boule; limited oven batch.".to_string(),
                base_price_minor: 1100,
                is_digital: false,
                track_inventory: true,
                initial_stock: 24,
                variants: Vec::new(),
            },
        ],
        promotions: vec![BlueprintPromoSeed {
            code: "NEIGHBOR5".to_string(),
            discount_bps: None,
            fixed_off_minor: Some(500),
            min_subtotal_minor: 2500,
            max_uses_per_customer: 3,
        }],
    }
}

fn bp_sovereign_creator_marketplace() -> CommerceBlueprint {
    CommerceBlueprint {
        schema_version: BLUEPRINT_SCHEMA_VERSION,
        blueprint_id: "sovereign-creator-marketplace".to_string(),
        name: "Sovereign Multi-Tenant Marketplace".to_string(),
        vertical: "Multi-Tenant SaaS & Agency Fleet".to_string(),
        tagline:
            "Multi-store platform seed with Project Breakwater $0 live guardrails and flagship demo catalog."
                .to_string(),
        recommended_mode: DeploymentMode::MultiTenant,
        recommended_extensions: vec![
            "meow96-theme-tokens".to_string(),
            "meow96-linktree-nfc".to_string(),
            "meow96-signed-webhooks".to_string(),
        ],
        default_currency: "USD".to_string(),
        products: vec![BlueprintProductSeed {
            product_id: "bp_mkt_starter_kit".to_string(),
            sku: "MKT-FLAGSHIP-01".to_string(),
            title: "Flagship Collective Print Edition".to_string(),
            description:
                "Reference catalog item verifying multi-tenant catalog, inventory, and ledger isolation."
                    .to_string(),
            base_price_minor: 4500,
            is_digital: false,
            track_inventory: true,
            initial_stock: 50,
            variants: Vec::new(),
        }],
        promotions: vec![BlueprintPromoSeed {
            code: "WELCOME10".to_string(),
            discount_bps: Some(1_000),
            fixed_off_minor: None,
            min_subtotal_minor: 2000,
            max_uses_per_customer: 1,
        }],
    }
}

pub fn find_commerce_blueprint(blueprint_id: &str) -> Option<CommerceBlueprint> {
    let needle = blueprint_id.trim();
    catalog_commerce_blueprints_ref()
        .iter()
        .find(|b| b.blueprint_id.eq_ignore_ascii_case(needle))
        .cloned()
}

/// Converts a pure `BlueprintProductSeed` into a domain `Product` entity.
pub fn materialize_blueprint_product(
    tenant_id: &str,
    currency: &CurrencyCode,
    seed: &BlueprintProductSeed,
    now: DateTime<Utc>,
) -> Product {
    Product {
        product_id: seed.product_id.clone(),
        tenant_id: tenant_id.to_string(),
        sku: seed.sku.clone(),
        title: seed.title.clone(),
        description: seed.description.clone(),
        currency: *currency,
        base_price_minor: seed.base_price_minor,
        tax_class: TaxClass::Standard,
        is_digital: seed.is_digital,
        track_inventory: seed.track_inventory,
        active: true,
        variants: seed
            .variants
            .iter()
            .map(|v| ProductVariant {
                variant_id: v.variant_id.clone(),
                sku: v.sku.clone(),
                label: v.label.clone(),
                price_minor: v.price_minor,
                min_qty: 1,
                max_qty: Some(10),
                retired: false,
                version: 1,
            })
            .collect(),
        price_books: Vec::new(),
        version: 1,
        updated_at: now,
    }
}

/// Converts a pure `BlueprintPromoSeed` into a domain `Promotion` entity.
pub fn materialize_blueprint_promo(
    tenant_id: &str,
    currency: &CurrencyCode,
    seed: &BlueprintPromoSeed,
    now: DateTime<Utc>,
) -> Promotion {
    let rule = if let Some(bps) = seed.discount_bps {
        PromotionRule::PercentOff { bps }
    } else {
        PromotionRule::FixedOff {
            amount_minor: seed.fixed_off_minor.unwrap_or(500),
        }
    };
    Promotion {
        code: seed.code.clone(),
        tenant_id: tenant_id.to_string(),
        currency: *currency,
        rule,
        stackable: false,
        min_subtotal_minor: seed.min_subtotal_minor,
        max_discount_minor: None,
        starts_at: Some(now),
        expires_at: None,
        max_uses_total: Some(10_000),
        used_count: 0,
        max_uses_per_customer: Some(seed.max_uses_per_customer),
        active: true,
    }
}
