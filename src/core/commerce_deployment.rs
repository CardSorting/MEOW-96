// [LAYER: CORE]
//! WordPress-Style Initial Deployment Setup, Single-Tenant vs. Multi-Tenant Mode Enforcement,
//! Environment Preflight Checks, and Explicit Operator Obligation Acknowledgement (`0% I/O`).

use chrono::Utc;
use uuid::Uuid;

use crate::core::commerce_kernel::CommerceKernel;
use crate::domain::interfaces::{
    CommerceError, CurrencyCode, DurableSnapshotEnvelope, PaymentExecutionMode, SkuKey,
};
use crate::domain::tenant::{
    authorize, build_four_commerce_freedoms, build_mode_disclosures, catalog_commerce_blueprints,
    find_commerce_blueprint, materialize_blueprint_product, materialize_blueprint_promo,
    validate_store_slug, ApplyBlueprintOutcome, CommerceBlueprint, DeploymentInstallationState,
    DeploymentMode, DeploymentPreflightCheck, InitializeDeploymentInput,
    InitializeDeploymentOutcome, Permission, PortabilityImportOutcome, PortabilityManifest,
    PortabilityVerifyReport, PreflightStatus, Principal, SetupStatusResponse, Tenant, TenantQuota,
    TenantRole, TenantStatus, UpdateDeploymentModeInput,
};
use crate::plumbing::crypto::{constant_time_eq, sha256_hex};

/// Bounded maximum portable snapshot payload accepted over HTTP (16 MiB).
const MAX_PORTABLE_PAYLOAD_BYTES: usize = 16 * 1024 * 1024;
const EXPECTED_PORTABLE_SCHEMA_VERSION: u32 = 4;

#[derive(serde::Deserialize)]
struct PortablePayloadHeader {
    #[serde(default)]
    tenants: Vec<serde_json::Value>,
    #[serde(default)]
    products: Vec<serde_json::Value>,
    #[serde(default)]
    stock_buckets: Vec<serde_json::Value>,
    #[serde(default)]
    orders: Vec<serde_json::Value>,
    #[serde(default)]
    ledger: PortableLedgerHeader,
    #[serde(default)]
    deployment: Option<DeploymentInstallationState>,
}

#[derive(Default, serde::Deserialize)]
struct PortableLedgerHeader {
    #[serde(default)]
    journals: Vec<serde_json::Value>,
}

impl CommerceKernel {
    /// Returns whether this deployment is currently enforcing `SingleTenant` (`max_tenants = 1`).
    pub(crate) fn is_single_tenant_enforced(&self) -> bool {
        if let Some(env_mode) = self.deployment_ctx.env_mode_override {
            return env_mode == DeploymentMode::SingleTenant;
        }
        self.tenants
            .get_deployment_state()
            .is_some_and(|s| s.installed && s.mode == DeploymentMode::SingleTenant)
    }

    /// Enforces `SingleTenant` (`max 1 store`) before inserting a new tenant.
    pub(crate) fn enforce_tenant_creation_mode_policy(&self) -> Result<(), CommerceError> {
        if self.is_single_tenant_enforced() && !self.tenants.list_tenants().is_empty() {
            return Err(CommerceError::Forbidden(
                "single_tenant_limit_reached: deployment is locked to single_tenant mode (max 1 store); upgrade via PUT /api/v1/setup/mode as PlatformAdmin with acknowledged marketplace obligations to host additional stores"
                    .to_string(),
            ));
        }
        Ok(())
    }

    /// Returns the public, secret-free WordPress-style setup status, preflight checks,
    /// and plain-English Single-Tenant vs. Multi-Tenant obligation disclosures.
    pub fn setup_status(&self) -> SetupStatusResponse {
        let state = self.tenants.get_deployment_state();
        let tenants = self.tenants.list_tenants();
        let tenant_count = tenants.len();
        let installed = state.as_ref().is_some_and(|s| s.installed);
        let mode = self
            .deployment_ctx
            .env_mode_override
            .or_else(|| state.as_ref().map(|s| s.mode))
            .unwrap_or(DeploymentMode::SingleTenant);
        let primary = tenants.first();
        let primary_tenant_id = state
            .as_ref()
            .and_then(|s| s.primary_tenant_id.clone())
            .or_else(|| primary.map(|t| t.tenant_id.clone()));
        let primary_store_slug = state
            .as_ref()
            .and_then(|s| s.primary_store_slug.clone())
            .or_else(|| primary.map(|t| t.slug.clone()));
        let site_name = state
            .as_ref()
            .map(|s| s.site_name.clone())
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "MEOW96 Store".to_string());
        let allow_additional_tenants = !self.is_single_tenant_enforced() || tenant_count == 0;
        let live_budget = self
            .breakwater
            .get_policy()
            .map(|p| p.effective_global_budget_minor(Utc::now()))
            .unwrap_or(0);

        let preflight = self.build_deployment_preflight(installed, mode, live_budget);

        SetupStatusResponse {
            installed,
            mode,
            mode_locked_by_env: self.deployment_ctx.env_mode_override.is_some(),
            setup_token_required: self.deployment_ctx.setup_token_sha256.is_some(),
            site_name,
            primary_tenant_id,
            primary_store_slug,
            tenant_count,
            allow_additional_tenants,
            live_payments_default_budget_minor: live_budget,
            preflight,
            mode_disclosures: build_mode_disclosures(),
        }
    }

    fn build_deployment_preflight(
        &self,
        installed: bool,
        mode: DeploymentMode,
        live_budget_minor: i64,
    ) -> Vec<DeploymentPreflightCheck> {
        let mut checks = Vec::with_capacity(6);
        checks.push(if self.deployment_ctx.sqlite_durable {
            DeploymentPreflightCheck {
                name: "storage_durability".to_string(),
                status: PreflightStatus::Ok,
                detail: "Persistent 7-store SQLite WAL pool (0o600, secure_delete=ON) active."
                    .to_string(),
                remediation: None,
            }
        } else {
            DeploymentPreflightCheck {
                name: "storage_durability".to_string(),
                status: PreflightStatus::Warning,
                detail: "Running in volatile in-memory storage; data resets on process restart."
                    .to_string(),
                remediation: Some(
                    "Set MEOW96_SQLITE_PATH=./.data/meow96.sqlite on persistent disk before production use."
                        .to_string(),
                ),
            }
        });

        checks.push(match self.default_execution_mode {
            PaymentExecutionMode::Live => DeploymentPreflightCheck {
                name: "breakwater_live_guard".to_string(),
                status: PreflightStatus::Ok,
                detail: format!(
                    "Project Breakwater Live Guard active (current effective global budget: {live_budget_minor} minor units)."
                ),
                remediation: if live_budget_minor == 0 {
                    Some(
                        "Live card settlement stays safely OFF ($0) until an operator explicitly activates a funded pilot."
                            .to_string(),
                    )
                } else {
                    None
                },
            },
            PaymentExecutionMode::TestSandbox => DeploymentPreflightCheck {
                name: "breakwater_live_guard".to_string(),
                status: PreflightStatus::Ok,
                detail: "TestSandbox mode active (simulated rails only; zero real card charges)."
                    .to_string(),
                remediation: None,
            },
        });

        checks.push(if self.deployment_ctx.stripe_external_configured {
            DeploymentPreflightCheck {
                name: "payment_gateway".to_string(),
                status: PreflightStatus::Ok,
                detail:
                    "External Stripe HTTPS/TLS gateway configured (zero redirects, 3DS2 enforced)."
                        .to_string(),
                remediation: None,
            }
        } else {
            DeploymentPreflightCheck {
                name: "payment_gateway".to_string(),
                status: PreflightStatus::Ok,
                detail: "Simulated payment gateway active (safe for local R&D and test checkout)."
                    .to_string(),
                remediation: Some(
                    "Set MEOW96_STRIPE_SECRET_KEY when ready to connect Stripe Sandbox or Live."
                        .to_string(),
                ),
            }
        });

        checks.push(if self.deployment_ctx.internal_secret_configured {
            DeploymentPreflightCheck {
                name: "internal_secret".to_string(),
                status: PreflightStatus::Ok,
                detail: "MEOW96_INTERNAL_SECRET configured for SRE diagnostics, metrics, and sweeps."
                    .to_string(),
                remediation: None,
            }
        } else {
            DeploymentPreflightCheck {
                name: "internal_secret".to_string(),
                status: PreflightStatus::Warning,
                detail: "MEOW96_INTERNAL_SECRET is not set.".to_string(),
                remediation: Some(
                    "Set MEOW96_INTERNAL_SECRET (>= 16 chars) before binding non-loopback or loading sk_live_*."
                        .to_string(),
                ),
            }
        });

        checks.push(if installed {
            DeploymentPreflightCheck {
                name: "installer_lock".to_string(),
                status: PreflightStatus::Ok,
                detail: "First-run installer completed and permanently locked (409 Conflict on replay)."
                    .to_string(),
                remediation: None,
            }
        } else if self.deployment_ctx.setup_token_sha256.is_some() {
            DeploymentPreflightCheck {
                name: "installer_lock".to_string(),
                status: PreflightStatus::Ok,
                detail: "First-run installer protected by MEOW96_SETUP_TOKEN.".to_string(),
                remediation: None,
            }
        } else {
            DeploymentPreflightCheck {
                name: "installer_lock".to_string(),
                status: PreflightStatus::Warning,
                detail: "First-run installer is open until completed.".to_string(),
                remediation: Some(
                    "Complete setup immediately or set MEOW96_SETUP_TOKEN on public cloud deployments."
                        .to_string(),
                ),
            }
        });

        checks.push(DeploymentPreflightCheck {
            name: "deployment_mode".to_string(),
            status: PreflightStatus::Ok,
            detail: if self.deployment_ctx.env_mode_override.is_some() {
                format!(
                    "Deployment topology pinned to '{}' via MEOW96_DEPLOYMENT_MODE.",
                    mode.as_str()
                )
            } else {
                format!(
                    "Selectable during first-run setup (default recommendation: '{}').",
                    mode.as_str()
                )
            },
            remediation: None,
        });

        checks
    }

    /// Executes the atomic, one-shot WordPress-style installation: validates pre-conditions,
    /// checks optional `MEOW96_SETUP_TOKEN`, enforces explicit obligation acknowledgement,
    /// provisions the primary storefront, issues one-time SHA-256-hashed Admin/Owner Bearer tokens,
    /// and permanently locks the installer against subsequent calls.
    pub fn initialize_deployment(
        &self,
        input: InitializeDeploymentInput,
    ) -> Result<InitializeDeploymentOutcome, CommerceError> {
        let _setup_guard = self.money_locks.lock_key("deployment:setup");

        if self
            .tenants
            .get_deployment_state()
            .is_some_and(|s| s.installed)
            || !self.tenants.list_tenants().is_empty()
        {
            return Err(CommerceError::Conflict(
                "MEOW96 installation is already completed and locked".to_string(),
            ));
        }

        if let Some(ref expected_hash) = self.deployment_ctx.setup_token_sha256 {
            let provided = input
                .setup_token
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| {
                    CommerceError::Unauthorized(
                        "MEOW96_SETUP_TOKEN is required to initialize this deployment".to_string(),
                    )
                })?;
            let actual_hash = sha256_hex(provided.as_bytes());
            if !constant_time_eq(expected_hash.as_bytes(), actual_hash.as_bytes()) {
                return Err(CommerceError::Unauthorized(
                    "invalid setup_token for deployment initialization".to_string(),
                ));
            }
        }

        if let Some(pinned) = self.deployment_ctx.env_mode_override {
            if input.mode != pinned {
                return Err(CommerceError::BadRequest(format!(
                    "deployment mode is pinned to '{}' by MEOW96_DEPLOYMENT_MODE",
                    pinned.as_str()
                )));
            }
        }

        let site_name = input.site_name.trim().to_string();
        let store_name = input.primary_store_name.trim().to_string();
        if site_name.is_empty() || site_name.len() > 120 {
            return Err(CommerceError::BadRequest(
                "site_name must be 1-120 characters".to_string(),
            ));
        }
        if store_name.is_empty() || store_name.len() > 120 {
            return Err(CommerceError::BadRequest(
                "primary_store_name must be 1-120 characters".to_string(),
            ));
        }
        let slug = validate_store_slug(&input.primary_store_slug)?;
        let currency = CurrencyCode::parse(&input.default_currency)?;

        let admin_user_id = input.admin_user_id.trim().to_string();
        let valid_user = (2..=64).contains(&admin_user_id.len())
            && admin_user_id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'));
        if !valid_user {
            return Err(CommerceError::BadRequest(
                "admin_user_id must be 2-64 chars of [A-Za-z0-9._-]".to_string(),
            ));
        }
        let admin_email = input.admin_email.trim().to_string();
        if admin_email.len() < 5 || admin_email.len() > 160 || !admin_email.contains('@') {
            return Err(CommerceError::BadRequest(
                "valid admin_email is required".to_string(),
            ));
        }

        let expected_phrase = input.mode.required_acknowledgement_phrase();
        if input.acknowledgement_phrase.trim() != expected_phrase {
            return Err(CommerceError::BadRequest(format!(
                "explicit operator obligation acknowledgement required: acknowledgement_phrase must equal '{expected_phrase}'"
            )));
        }

        let selected_blueprint = match input
            .blueprint_id
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            Some(bp_id) => Some(find_commerce_blueprint(bp_id).ok_or_else(|| {
                CommerceError::BadRequest(format!(
                    "unknown blueprint_id '{bp_id}'; call GET /api/v1/setup/blueprints for valid vertical blueprints"
                ))
            })?),
            None => None,
        };

        let now = Utc::now();
        let tenant_id = format!("ten_{}", slug.replace('-', "_"));
        let tenant = Tenant {
            tenant_id: tenant_id.clone(),
            slug: slug.clone(),
            display_name: store_name,
            default_currency: currency,
            default_tax_bps: 0,
            tax_rules: Vec::new(),
            shipping_taxable: false,
            platform_fee_bps: if input.mode == DeploymentMode::SingleTenant {
                0
            } else {
                250
            },
            webhook_secret: format!("whsec_{}", Uuid::new_v4().simple()),
            status: TenantStatus::Active,
            quarantine_reason: None,
            quota: TenantQuota::default(),
            created_at: now,
            updated_at: now,
        };
        self.tenants.create_tenant(tenant)?;

        let admin_bearer_token = format!(
            "meow96_adm_{}{}",
            Uuid::new_v4().simple(),
            Uuid::new_v4().simple()
        );
        let store_owner_bearer_token = format!(
            "meow96_own_{}{}",
            Uuid::new_v4().simple(),
            Uuid::new_v4().simple()
        );

        self.tenants.register_token(
            &admin_bearer_token,
            Principal {
                tenant_id: "platform".to_string(),
                user_id: admin_user_id.clone(),
                email: Some(admin_email.clone()),
                role: TenantRole::PlatformAdmin,
                segment: None,
            },
        );
        self.tenants.register_token(
            &store_owner_bearer_token,
            Principal {
                tenant_id: tenant_id.clone(),
                user_id: format!("owner_{slug}"),
                email: Some(admin_email.clone()),
                role: TenantRole::TenantOwner,
                segment: None,
            },
        );

        let installation = self
            .tenants
            .save_deployment_state(DeploymentInstallationState {
                installed: true,
                mode: input.mode,
                site_name,
                primary_tenant_id: Some(tenant_id.clone()),
                primary_store_slug: Some(slug.clone()),
                admin_user_id: Some(admin_user_id.clone()),
                admin_email: Some(admin_email),
                obligations_acknowledged: true,
                acknowledgement_phrase: Some(expected_phrase.to_string()),
                acknowledged_at: Some(now),
                installed_at: Some(now),
                version: 1,
            })?;

        let next_steps = match input.mode {
            DeploymentMode::SingleTenant => vec![
                "Store your one-time PlatformAdmin and StoreOwner Bearer tokens in a password manager; only SHA-256 hashes are stored on disk.".to_string(),
                format!("Open your storefront at /store/{slug} or manage products in /console."),
                "Add products and inventory via POST /api/v1/stores/{slug}/products and PUT /api/v1/stores/{slug}/inventory.".to_string(),
                "Verify MEOW96_SQLITE_PATH and HTTPS TLS termination before connecting live Stripe credentials.".to_string(),
            ],
            DeploymentMode::MultiTenant => vec![
                "Store your one-time PlatformAdmin and StoreOwner Bearer tokens in a password manager; only SHA-256 hashes are stored on disk.".to_string(),
                "Live seller payments remain OFF ($0 default Breakwater allowance) until you explicitly activate a funded pilot via POST /api/v1/breakwater/pilot.".to_string(),
                "Provision additional storefronts via PlatformAdmin POST /api/v1/tenants and review Connect liability terms in docs/SECURITY_BEST_PRACTICES.md.".to_string(),
                "Ensure /api/v1/webhooks/payments and /api/v1/webhooks/breakwater stay publicly reachable for 1-strike dispute auto-quarantine.".to_string(),
            ],
        };

        let blueprint_applied = if let Some(ref bp) = selected_blueprint {
            Some(self.seed_blueprint_for_tenant(
                &tenant_id,
                &slug,
                &currency,
                bp,
                &admin_user_id,
            )?)
        } else {
            None
        };

        Ok(InitializeDeploymentOutcome {
            installation,
            primary_tenant_id: tenant_id,
            primary_store_slug: slug,
            admin_bearer_token,
            store_owner_bearer_token,
            blueprint_applied,
            next_steps,
        })
    }

    /// Returns all declarative vertical commerce blueprints (`meow96-blueprint.v1`).
    pub fn list_blueprints(&self) -> Vec<CommerceBlueprint> {
        catalog_commerce_blueprints()
    }

    /// Applies a declarative vertical commerce blueprint to an existing store (`TenantOwner`/`Staff`/`PlatformAdmin`).
    pub fn apply_blueprint_to_store(
        &self,
        principal: &Principal,
        store_slug: &str,
        blueprint_id: &str,
    ) -> Result<ApplyBlueprintOutcome, CommerceError> {
        let tenant = self.tenants.get_tenant_by_slug(store_slug)?;
        authorize(principal, &tenant.tenant_id, Permission::CatalogWrite)?;
        let bp = find_commerce_blueprint(blueprint_id).ok_or_else(|| {
            CommerceError::NotFound(format!("blueprint '{blueprint_id}' not found"))
        })?;
        self.seed_blueprint_for_tenant(
            &tenant.tenant_id,
            &tenant.slug,
            &tenant.default_currency,
            &bp,
            &principal.user_id,
        )
    }

    fn seed_blueprint_for_tenant(
        &self,
        tenant_id: &str,
        store_slug: &str,
        currency: &CurrencyCode,
        bp: &CommerceBlueprint,
        actor_id: &str,
    ) -> Result<ApplyBlueprintOutcome, CommerceError> {
        let now = Utc::now();
        let mut products_seeded = 0usize;
        let mut stock_buckets_seeded = 0usize;
        let mut total_units_seeded = 0i64;
        let mut promotions_seeded = 0usize;

        for p_seed in &bp.products {
            let product = materialize_blueprint_product(tenant_id, currency, p_seed, now);
            self.catalog.upsert_product(product)?;
            products_seeded += 1;

            if p_seed.track_inventory {
                if p_seed.variants.is_empty() {
                    if p_seed.initial_stock > 0 {
                        let key = SkuKey {
                            tenant_id: tenant_id.to_string(),
                            product_id: p_seed.product_id.clone(),
                            variant_id: None,
                            warehouse_id: "wh_primary".to_string(),
                        };
                        self.inventory
                            .set_stock(key, p_seed.initial_stock, actor_id)?;
                        stock_buckets_seeded += 1;
                        total_units_seeded += p_seed.initial_stock;
                    }
                } else {
                    for v in &p_seed.variants {
                        if v.initial_stock > 0 {
                            let key = SkuKey {
                                tenant_id: tenant_id.to_string(),
                                product_id: p_seed.product_id.clone(),
                                variant_id: Some(v.variant_id.clone()),
                                warehouse_id: "wh_primary".to_string(),
                            };
                            self.inventory.set_stock(key, v.initial_stock, actor_id)?;
                            stock_buckets_seeded += 1;
                            total_units_seeded += v.initial_stock;
                        }
                    }
                }
            }
        }

        for promo_seed in &bp.promotions {
            let promo = materialize_blueprint_promo(tenant_id, currency, promo_seed, now);
            self.promotions.upsert_promotion(promo)?;
            promotions_seeded += 1;
        }

        let conservation = self.inventory.verify_conservation();
        Ok(ApplyBlueprintOutcome {
            blueprint_id: bp.blueprint_id.clone(),
            blueprint_name: bp.name.clone(),
            tenant_id: tenant_id.to_string(),
            store_slug: store_slug.to_string(),
            products_seeded,
            stock_buckets_seeded,
            total_units_seeded,
            promotions_seeded,
            inventory_conservation_healthy: conservation.healthy,
        })
    }

    /// Controlled `PlatformAdmin`-only mode transition (e.g. intentionally upgrading a
    /// Single-Tenant store into a Multi-Tenant marketplace after acknowledging obligations).
    pub fn update_deployment_mode(
        &self,
        principal: &Principal,
        input: UpdateDeploymentModeInput,
    ) -> Result<DeploymentInstallationState, CommerceError> {
        authorize(principal, "platform", Permission::PlatformOps)?;
        if self.deployment_ctx.env_mode_override.is_some() {
            return Err(CommerceError::Conflict(
                "deployment mode is pinned via MEOW96_DEPLOYMENT_MODE environment variable; update deployment configuration to change modes"
                    .to_string(),
            ));
        }
        if input.reason.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "reason is required for deployment mode change".to_string(),
            ));
        }
        let expected_phrase = input.mode.required_acknowledgement_phrase();
        if input.acknowledgement_phrase.trim() != expected_phrase {
            return Err(CommerceError::BadRequest(format!(
                "explicit obligation acknowledgement required: acknowledgement_phrase must equal '{expected_phrase}'"
            )));
        }

        let _setup_guard = self.money_locks.lock_key("deployment:setup");
        let tenants = self.tenants.list_tenants();
        if input.mode == DeploymentMode::SingleTenant && tenants.len() > 1 {
            return Err(CommerceError::Conflict(format!(
                "cannot downgrade to single_tenant mode while {} stores exist (must have <= 1 store)",
                tenants.len()
            )));
        }

        let now = Utc::now();
        let mut next = self.tenants.get_deployment_state().unwrap_or_default();
        next.installed = true;
        next.mode = input.mode;
        next.obligations_acknowledged = true;
        next.acknowledgement_phrase = Some(expected_phrase.to_string());
        next.acknowledged_at = Some(now);
        if next.installed_at.is_none() {
            next.installed_at = Some(now);
        }
        if next.primary_tenant_id.is_none() {
            if let Some(first) = tenants.first() {
                next.primary_tenant_id = Some(first.tenant_id.clone());
                next.primary_store_slug = Some(first.slug.clone());
            }
        }
        next.version = next.version.saturating_add(1);
        self.tenants.save_deployment_state(next)
    }

    /// Returns the public, secret-free Sovereign Ecosystem & `.org` <-> `.com` Portability Manifest
    /// (live kernel site health, inventory conservation proof, ExpressSettling reserve, and 4 Freedoms).
    pub fn portability_manifest(&self) -> PortabilityManifest {
        let status = self.setup_status();
        let diag = self.diagnostics();
        PortabilityManifest {
            kernel: "meow96".to_string(),
            version: env!("CARGO_PKG_VERSION").to_string(),
            license: "Apache-2.0".to_string(),
            deployment_mode: status.mode,
            installed: status.installed,
            sqlite_durable: self.deployment_ctx.sqlite_durable,
            snapshot_schema_version: EXPECTED_PORTABLE_SCHEMA_VERSION,
            portability_guarantee: "zero_lock_in_sha256_v4".to_string(),
            inventory_conservation_healthy: diag.inventory_conservation.healthy,
            tenant_count: status.tenant_count,
            checkout_express_reserve_slots: diag.checkout_admission.express_reserve_slots,
            four_commerce_freedoms: build_four_commerce_freedoms(),
            preflight: status.preflight,
        }
    }

    /// Exports a complete, SHA-256-sealed Snapshot v4 bundle for lossless `.org` <-> `.com`
    /// migration after verifying `PlatformOps` authorization and inventory conservation.
    pub fn export_portable_bundle(
        &self,
        principal: &Principal,
    ) -> Result<DurableSnapshotEnvelope, CommerceError> {
        authorize(principal, "platform", Permission::PlatformOps)?;
        let conservation = self.inventory.verify_conservation();
        if !conservation.healthy {
            return Err(CommerceError::InvariantViolation(
                "cannot seal portable bundle while inventory conservation is unhealthy".to_string(),
            ));
        }
        self.export_snapshot()
    }

    /// Zero-mutation dry-run verification of a SHA-256-sealed Snapshot v4 bundle before import.
    pub fn verify_portable_bundle(
        &self,
        principal: &Principal,
        envelope: &DurableSnapshotEnvelope,
    ) -> Result<PortabilityVerifyReport, CommerceError> {
        authorize(principal, "platform", Permission::PlatformOps)?;
        if envelope.payload_json.len() > MAX_PORTABLE_PAYLOAD_BYTES {
            return Err(CommerceError::BadRequest(format!(
                "portable bundle exceeds maximum {MAX_PORTABLE_PAYLOAD_BYTES} bytes"
            )));
        }
        let computed = sha256_hex(envelope.payload_json.as_bytes());
        let checksum_valid =
            constant_time_eq(computed.as_bytes(), envelope.sha256_checksum.as_bytes());
        let schema_ok = envelope.schema_version == EXPECTED_PORTABLE_SCHEMA_VERSION;
        let parsed = serde_json::from_str::<PortablePayloadHeader>(&envelope.payload_json).ok();
        let ready_to_import = checksum_valid && schema_ok && parsed.is_some();

        let (
            deployment_mode,
            tenants_count,
            products_count,
            stock_buckets_count,
            orders_count,
            journal_entries_count,
        ) = match parsed {
            Some(p) => (
                p.deployment.map(|d| d.mode),
                p.tenants.len(),
                p.products.len(),
                p.stock_buckets.len(),
                p.orders.len(),
                p.ledger.journals.len(),
            ),
            None => (None, 0, 0, 0, 0, 0),
        };

        Ok(PortabilityVerifyReport {
            schema_version: envelope.schema_version,
            checksum_valid,
            sha256_checksum: envelope.sha256_checksum.clone(),
            payload_bytes: envelope.payload_json.len(),
            ready_to_import,
            deployment_mode,
            tenants_count,
            products_count,
            stock_buckets_count,
            orders_count,
            journal_entries_count,
        })
    }

    /// Atomically verifies and imports a SHA-256-sealed Snapshot v4 bundle (`PlatformAdmin` only),
    /// proving post-restore inventory conservation for lossless `.org` <-> `.com` migration.
    pub fn import_portable_bundle(
        &self,
        principal: &Principal,
        envelope: &DurableSnapshotEnvelope,
    ) -> Result<PortabilityImportOutcome, CommerceError> {
        authorize(principal, "platform", Permission::PlatformOps)?;
        if envelope.schema_version != EXPECTED_PORTABLE_SCHEMA_VERSION {
            return Err(CommerceError::BadRequest(format!(
                "unsupported snapshot schema_version {} (expected {})",
                envelope.schema_version, EXPECTED_PORTABLE_SCHEMA_VERSION
            )));
        }
        if envelope.payload_json.len() > MAX_PORTABLE_PAYLOAD_BYTES {
            return Err(CommerceError::BadRequest(format!(
                "portable bundle exceeds maximum {MAX_PORTABLE_PAYLOAD_BYTES} bytes"
            )));
        }
        let _setup_guard = self.money_locks.lock_key("deployment:setup");
        let report = self.restore_snapshot(envelope)?;
        let conservation = self.inventory.verify_conservation();

        Ok(PortabilityImportOutcome {
            schema_version: report.schema_version,
            sha256_checksum: report.sha256_checksum,
            tenants_restored: report.tenants_restored,
            products_restored: report.products_restored,
            stock_buckets_restored: report.stock_buckets_restored,
            orders_restored: report.orders_restored,
            journal_entries_restored: report.journal_entries_restored,
            inventory_conservation_healthy: conservation.healthy,
        })
    }
}
