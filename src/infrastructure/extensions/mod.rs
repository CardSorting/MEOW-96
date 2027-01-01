// [LAYER: INFRASTRUCTURE]
//! Quarantined In-Memory & Physically Isolated SQLite WAL Storage for Creator Extensions.
//! Completely decoupled from `CommerceKernel` SQLite WAL pools, inventory stripes, and checkout
//! bulkheads. Uses deterministic FIFO eviction to guarantee bounded memory at all times.

#[cfg(feature = "sqlite-wal")]
pub mod sqlite;
#[cfg(feature = "sqlite-wal")]
pub use sqlite::SqliteExtensionsStore;

use std::collections::{BTreeMap, VecDeque};

use serde::{Deserialize, Serialize};

use crate::domain::interfaces::{
    BioProfileConfig, CommerceError, ExtensionCapability, ExtensionManifest,
    ExtensionQuarantineStatus, ExtensionTrustTier, ExtensionsPortableBundle,
    ExtensionsRestoreReport, IExtensionHub, InstallExtensionInput, InstalledExtensionRecord,
    MicroAppListing, MusicAlbum, PaidDmMessage, MAX_BIO_LINKS, MAX_EXTENSION_ITEMS_PER_STORE,
    MAX_INSTALLED_EXTENSIONS_PER_STORE, MAX_NFC_NDEF_BYTES,
};
use crate::plumbing::crypto::{constant_time_eq, sha256_hex};
use crate::plumbing::sync::SharedState;

const MAX_STORES: usize = 256;
const EXT_BUNDLE_SCHEMA_VERSION: u32 = 1;
const MAX_EXT_BUNDLE_BYTES: usize = 8 * 1024 * 1024;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub(crate) struct ExtensionsSnapshotPayload {
    #[serde(default)]
    pub installed: Vec<InstalledExtensionRecord>,
    #[serde(default)]
    pub micro_apps: Vec<MicroAppListing>,
    #[serde(default)]
    pub bio_profiles: Vec<BioProfileConfig>,
    #[serde(default)]
    pub paid_dms: Vec<PaidDmMessage>,
    #[serde(default)]
    pub music_albums: Vec<MusicAlbum>,
}

pub(crate) fn seal_portable_payload(
    payload: &ExtensionsSnapshotPayload,
) -> Result<ExtensionsPortableBundle, CommerceError> {
    let payload_json = serde_json::to_string(payload)
        .map_err(|e| CommerceError::Internal(format!("extensions snapshot encode failed: {e}")))?;
    let sha256_checksum = sha256_hex(payload_json.as_bytes());
    Ok(ExtensionsPortableBundle {
        schema_version: EXT_BUNDLE_SCHEMA_VERSION,
        sha256_checksum,
        payload_json,
    })
}

pub(crate) fn parse_and_verify_portable_payload(
    bundle: &ExtensionsPortableBundle,
) -> Result<ExtensionsSnapshotPayload, CommerceError> {
    if bundle.schema_version != EXT_BUNDLE_SCHEMA_VERSION {
        return Err(CommerceError::BadRequest(format!(
            "unsupported extensions bundle schema_version {} (expected {})",
            bundle.schema_version, EXT_BUNDLE_SCHEMA_VERSION
        )));
    }
    if bundle.payload_json.len() > MAX_EXT_BUNDLE_BYTES {
        return Err(CommerceError::BadRequest(format!(
            "extensions bundle exceeds max {MAX_EXT_BUNDLE_BYTES} bytes"
        )));
    }
    let computed = sha256_hex(bundle.payload_json.as_bytes());
    if !constant_time_eq(computed.as_bytes(), bundle.sha256_checksum.as_bytes()) {
        return Err(CommerceError::InvariantViolation(
            "extensions bundle sha256 checksum mismatch".to_string(),
        ));
    }
    serde_json::from_str::<ExtensionsSnapshotPayload>(&bundle.payload_json)
        .map_err(|e| CommerceError::BadRequest(format!("invalid extensions snapshot payload: {e}")))
}

struct BoundedBucket<T> {
    by_store: BTreeMap<String, VecDeque<T>>,
    store_order: VecDeque<String>,
}

impl<T> Default for BoundedBucket<T> {
    fn default() -> Self {
        Self {
            by_store: BTreeMap::new(),
            store_order: VecDeque::new(),
        }
    }
}

impl<T> BoundedBucket<T> {
    fn push_bounded(&mut self, slug: &str, item: T, max_per_store: usize) {
        if !self.by_store.contains_key(slug) {
            if self.store_order.len() >= MAX_STORES {
                if let Some(evicted) = self.store_order.pop_front() {
                    self.by_store.remove(&evicted);
                }
            }
            self.store_order.push_back(slug.to_string());
        }
        let entries = self.by_store.entry(slug.to_string()).or_default();
        if entries.len() >= max_per_store {
            entries.pop_front();
        }
        entries.push_back(item);
    }

    fn total_items(&self) -> usize {
        self.by_store.values().map(VecDeque::len).sum()
    }
}

#[derive(Default)]
struct BoundedProfiles {
    by_store: BTreeMap<String, BioProfileConfig>,
    store_order: VecDeque<String>,
}

impl BoundedProfiles {
    fn upsert(&mut self, slug: &str, profile: BioProfileConfig) {
        if !self.by_store.contains_key(slug) {
            if self.store_order.len() >= MAX_STORES {
                if let Some(evicted) = self.store_order.pop_front() {
                    self.by_store.remove(&evicted);
                }
            }
            self.store_order.push_back(slug.to_string());
        }
        self.by_store.insert(slug.to_string(), profile);
    }
}

#[derive(Default)]
struct BoundedInstalled {
    by_store: BTreeMap<String, BTreeMap<String, InstalledExtensionRecord>>,
    store_order: VecDeque<String>,
}

impl BoundedInstalled {
    fn upsert(
        &mut self,
        slug: &str,
        record: InstalledExtensionRecord,
    ) -> Result<InstalledExtensionRecord, CommerceError> {
        if !self.by_store.contains_key(slug) {
            if self.store_order.len() >= MAX_STORES {
                if let Some(evicted) = self.store_order.pop_front() {
                    self.by_store.remove(&evicted);
                }
            }
            self.store_order.push_back(slug.to_string());
        }
        let store_map = self.by_store.entry(slug.to_string()).or_default();
        if !store_map.contains_key(&record.extension_id)
            && store_map.len() >= MAX_INSTALLED_EXTENSIONS_PER_STORE
        {
            return Err(CommerceError::BadRequest(format!(
                "store exceeds max {MAX_INSTALLED_EXTENSIONS_PER_STORE} installed extensions"
            )));
        }
        store_map.insert(record.extension_id.clone(), record.clone());
        Ok(record)
    }

    fn remove(&mut self, slug: &str, extension_id: &str) -> bool {
        self.by_store
            .get_mut(slug)
            .and_then(|m| m.remove(extension_id))
            .is_some()
    }
}

fn forbidden_core_surfaces() -> Vec<String> {
    vec![
        "commerce_kernel_locks".to_string(),
        "inventory_stripes".to_string(),
        "payment_execution".to_string(),
        "double_entry_ledger".to_string(),
    ]
}

fn build_manifest(
    extension_id: &str,
    name: &str,
    category: &str,
    version: &str,
    summary: &str,
    capabilities: Vec<ExtensionCapability>,
    api_prefix: &str,
) -> ExtensionManifest {
    let digest_seed = format!("{extension_id}:{version}:{category}:{api_prefix}:zero_coupling");
    ExtensionManifest {
        extension_id: extension_id.to_string(),
        name: name.to_string(),
        category: category.to_string(),
        version: version.to_string(),
        summary: summary.to_string(),
        trust_tier: ExtensionTrustTier::FirstPartyVerified,
        capabilities,
        forbidden_surfaces: forbidden_core_surfaces(),
        api_prefix: api_prefix.to_string(),
        zero_kernel_coupling: true,
        sha256_manifest_digest: sha256_hex(digest_seed.as_bytes()),
    }
}

pub(crate) fn default_verified_directory() -> Vec<ExtensionManifest> {
    vec![
        build_manifest(
            "meow96-micro-apps",
            "Micro-Apps & WASM Arcade",
            "creator",
            "1.0.0",
            "Publish sandboxed HTML5/WASM demos and interactive micro-apps inside your storefront without touching checkout locks.",
            vec![ExtensionCapability::StorefrontEmbed],
            "/api/v1/extensions/stores/:slug/micro-apps",
        ),
        build_manifest(
            "meow96-linktree-nfc",
            "Link-in-Bio & Web NFC Tap-to-Shop",
            "omnichannel",
            "1.0.0",
            "Bounded 24-link bio showcase with NTAG213/215 NFC NDEF tap-to-shop URLs for pop-ups, studio cards, and retail counters.",
            vec![ExtensionCapability::BioNfc, ExtensionCapability::StorefrontEmbed],
            "/api/v1/extensions/stores/:slug/linktree-nfc",
        ),
        build_manifest(
            "meow96-paid-dms",
            "Paid DMs & Commission Inbox",
            "creator",
            "1.0.0",
            "Accept paid fan messages, custom commission briefs, and VIP inquiries in an isolated creator inbox.",
            vec![ExtensionCapability::CreatorInbox],
            "/api/v1/extensions/stores/:slug/paid-dms",
        ),
        build_manifest(
            "meow96-music-streaming",
            "Album & Preview Audio Streaming",
            "media",
            "1.0.0",
            "Stream album previews, lossless tracks, and playlists right from your shop without slowing cart or drop settlement.",
            vec![ExtensionCapability::MediaStreaming, ExtensionCapability::StorefrontEmbed],
            "/api/v1/extensions/stores/:slug/music",
        ),
        build_manifest(
            "meow96-theme-tokens",
            "Zero-Bloat Theme Tokens & Scoped CSS",
            "design",
            "1.0.0",
            "Declarative WCAG 2.1 AA theme presets and scoped storefront tokens with zero untrusted third-party JavaScript execution.",
            vec![ExtensionCapability::ThemeOverlay],
            "/console/storefront",
        ),
        build_manifest(
            "meow96-signed-webhooks",
            "SSRF-Shielded Webhook & Ledger Relay",
            "integrations",
            "1.0.0",
            "Connect external ERPs, fulfillment systems, and accounting exports via HMAC-signed, connect-time IP-checked webhooks.",
            vec![ExtensionCapability::WebhookConsumer, ExtensionCapability::AnalyticsExport],
            "/api/v1/stores/:slug/webhooks/endpoints",
        ),
    ]
}

/// Strictly isolated storage hub for Micro-Apps/Games, Linktree NFC, Paid DMs, Music Streaming,
/// and the Capability-Scoped Quarantined Extension Directory.
#[derive(Clone, Default)]
pub struct QuarantinedExtensionsStore {
    micro_apps: SharedState<BoundedBucket<MicroAppListing>>,
    bio_profiles: SharedState<BoundedProfiles>,
    paid_dms: SharedState<BoundedBucket<PaidDmMessage>>,
    music_albums: SharedState<BoundedBucket<MusicAlbum>>,
    installed: SharedState<BoundedInstalled>,
}

impl QuarantinedExtensionsStore {
    pub fn new() -> Self {
        Self::default()
    }
}

const MAX_EXTENSION_URL_BYTES: usize = 2_048;
const MAX_PAID_DM_BODY_BYTES: usize = 4_096;
const MAX_ALBUM_TRACKS: usize = 100;

fn validate_safe_https_url(field: &str, url: &str) -> Result<(), CommerceError> {
    let trimmed = url.trim();
    if trimmed.is_empty() || trimmed.len() > MAX_EXTENSION_URL_BYTES {
        return Err(CommerceError::BadRequest(format!(
            "{field} must be a non-empty https:// URL (<= {MAX_EXTENSION_URL_BYTES} bytes)"
        )));
    }
    if !trimmed.starts_with("https://")
        || trimmed
            .bytes()
            .any(|b| b.is_ascii_control() || b.is_ascii_whitespace())
    {
        return Err(CommerceError::BadRequest(format!(
            "{field} must use https:// and contain no whitespace or control characters (javascript:/data:/http: forbidden)"
        )));
    }
    Ok(())
}

pub(crate) fn validate_micro_app(listing: &MicroAppListing) -> Result<(), CommerceError> {
    if listing.slug.trim().is_empty() || listing.title.trim().is_empty() {
        return Err(CommerceError::BadRequest(
            "micro-app requires non-empty slug and title".into(),
        ));
    }
    validate_safe_https_url("entry_url", &listing.entry_url)
}

pub(crate) fn validate_bio_profile(config: &BioProfileConfig) -> Result<(), CommerceError> {
    if config.slug.trim().is_empty() {
        return Err(CommerceError::BadRequest(
            "bio profile requires slug".into(),
        ));
    }
    if config.links.len() > MAX_BIO_LINKS {
        return Err(CommerceError::BadRequest(format!(
            "bio profile exceeds max {MAX_BIO_LINKS} links"
        )));
    }
    if config.nfc_tap_url.len() > MAX_NFC_NDEF_BYTES {
        return Err(CommerceError::BadRequest(format!(
            "nfc_tap_url exceeds max {MAX_NFC_NDEF_BYTES} bytes"
        )));
    }
    if !config.nfc_tap_url.trim().is_empty() {
        validate_safe_https_url("nfc_tap_url", &config.nfc_tap_url)?;
    }
    for link in &config.links {
        validate_safe_https_url("links[].url", &link.url)?;
    }
    Ok(())
}

pub(crate) fn validate_paid_dm(message: &PaidDmMessage) -> Result<(), CommerceError> {
    if message.slug.trim().is_empty() || message.body.trim().is_empty() {
        return Err(CommerceError::BadRequest(
            "paid DM requires non-empty slug and message body".into(),
        ));
    }
    if message.body.len() > MAX_PAID_DM_BODY_BYTES {
        return Err(CommerceError::BadRequest(format!(
            "paid DM body exceeds max {MAX_PAID_DM_BODY_BYTES} bytes"
        )));
    }
    if message.fee_minor < 0 {
        return Err(CommerceError::BadRequest(
            "paid DM fee_minor cannot be negative".into(),
        ));
    }
    Ok(())
}

pub(crate) fn validate_music_album(album: &MusicAlbum) -> Result<(), CommerceError> {
    if album.slug.trim().is_empty() || album.title.trim().is_empty() {
        return Err(CommerceError::BadRequest(
            "music album requires non-empty slug and title".into(),
        ));
    }
    if album.tracks.len() > MAX_ALBUM_TRACKS {
        return Err(CommerceError::BadRequest(format!(
            "music album exceeds max {MAX_ALBUM_TRACKS} tracks"
        )));
    }
    for track in &album.tracks {
        validate_safe_https_url("tracks[].stream_url", &track.stream_url)?;
    }
    Ok(())
}

impl IExtensionHub for QuarantinedExtensionsStore {
    fn quarantine_status(&self) -> ExtensionQuarantineStatus {
        let micro_apps_count = self.micro_apps.read().total_items();
        let linktree_profiles_count = self.bio_profiles.read().by_store.len();
        let paid_dms_count = self.paid_dms.read().total_items();
        let music_albums_count = self.music_albums.read().total_items();

        ExtensionQuarantineStatus {
            isolated: true,
            coupled_to_commerce_kernel: false,
            features: vec![
                "micro-apps-games".to_string(),
                "linktree-nfc".to_string(),
                "paid-dms".to_string(),
                "music-streaming".to_string(),
            ],
            micro_apps_count,
            linktree_profiles_count,
            paid_dms_count,
            music_albums_count,
            max_items_per_store: MAX_EXTENSION_ITEMS_PER_STORE,
        }
    }

    fn list_micro_apps(&self, slug: &str) -> Vec<MicroAppListing> {
        self.micro_apps
            .read()
            .by_store
            .get(slug)
            .map(|q| q.iter().cloned().collect())
            .unwrap_or_default()
    }

    fn publish_micro_app(
        &self,
        listing: MicroAppListing,
    ) -> Result<MicroAppListing, CommerceError> {
        validate_micro_app(&listing)?;
        let stored = listing.clone();
        self.micro_apps
            .write()
            .push_bounded(&stored.slug, listing, MAX_EXTENSION_ITEMS_PER_STORE);
        Ok(stored)
    }

    fn get_bio_profile(&self, slug: &str) -> Option<BioProfileConfig> {
        self.bio_profiles.read().by_store.get(slug).cloned()
    }

    fn save_bio_profile(
        &self,
        config: BioProfileConfig,
    ) -> Result<BioProfileConfig, CommerceError> {
        validate_bio_profile(&config)?;
        let stored = config.clone();
        self.bio_profiles.write().upsert(&stored.slug, config);
        Ok(stored)
    }

    fn list_paid_dms(&self, slug: &str) -> Vec<PaidDmMessage> {
        self.paid_dms
            .read()
            .by_store
            .get(slug)
            .map(|q| q.iter().cloned().collect())
            .unwrap_or_default()
    }

    fn send_paid_dm(&self, message: PaidDmMessage) -> Result<PaidDmMessage, CommerceError> {
        validate_paid_dm(&message)?;
        let stored = message.clone();
        self.paid_dms
            .write()
            .push_bounded(&stored.slug, message, MAX_EXTENSION_ITEMS_PER_STORE);
        Ok(stored)
    }

    fn list_music_albums(&self, slug: &str) -> Vec<MusicAlbum> {
        self.music_albums
            .read()
            .by_store
            .get(slug)
            .map(|q| q.iter().cloned().collect())
            .unwrap_or_default()
    }

    fn publish_music_album(&self, album: MusicAlbum) -> Result<MusicAlbum, CommerceError> {
        validate_music_album(&album)?;
        let stored = album.clone();
        self.music_albums
            .write()
            .push_bounded(&stored.slug, album, MAX_EXTENSION_ITEMS_PER_STORE);
        Ok(stored)
    }

    fn list_directory(&self) -> Vec<ExtensionManifest> {
        default_verified_directory()
    }

    fn list_installed(&self, slug: &str) -> Vec<InstalledExtensionRecord> {
        self.installed
            .read()
            .by_store
            .get(slug)
            .map(|m| m.values().cloned().collect())
            .unwrap_or_default()
    }

    fn install_extension(
        &self,
        slug: &str,
        input: InstallExtensionInput,
        now_ms: u64,
    ) -> Result<InstalledExtensionRecord, CommerceError> {
        let clean_slug = slug.trim();
        let clean_id = input.extension_id.trim();
        if clean_slug.is_empty() || clean_id.is_empty() {
            return Err(CommerceError::BadRequest(
                "installing an extension requires non-empty slug and extension_id".into(),
            ));
        }
        let manifest = default_verified_directory()
            .into_iter()
            .find(|m| m.extension_id == clean_id)
            .ok_or_else(|| {
                CommerceError::NotFound(format!(
                    "extension '{clean_id}' not found in verified quarantined directory"
                ))
            })?;
        let record = InstalledExtensionRecord {
            slug: clean_slug.to_string(),
            extension_id: manifest.extension_id,
            version: manifest.version,
            enabled: input.enabled.unwrap_or(true),
            granted_capabilities: manifest.capabilities,
            installed_at_ms: now_ms,
        };
        self.installed.write().upsert(clean_slug, record)
    }

    fn uninstall_extension(&self, slug: &str, extension_id: &str) -> Result<bool, CommerceError> {
        let clean_slug = slug.trim();
        let clean_id = extension_id.trim();
        if clean_slug.is_empty() || clean_id.is_empty() {
            return Err(CommerceError::BadRequest(
                "uninstalling an extension requires non-empty slug and extension_id".into(),
            ));
        }
        Ok(self.installed.write().remove(clean_slug, clean_id))
    }

    fn export_portable_bundle(&self) -> Result<ExtensionsPortableBundle, CommerceError> {
        let installed: Vec<InstalledExtensionRecord> = self
            .installed
            .read()
            .by_store
            .values()
            .flat_map(|m| m.values().cloned())
            .collect();
        let micro_apps: Vec<MicroAppListing> = self
            .micro_apps
            .read()
            .by_store
            .values()
            .flat_map(|q| q.iter().cloned())
            .collect();
        let bio_profiles: Vec<BioProfileConfig> = self
            .bio_profiles
            .read()
            .by_store
            .values()
            .cloned()
            .collect();
        let paid_dms: Vec<PaidDmMessage> = self
            .paid_dms
            .read()
            .by_store
            .values()
            .flat_map(|q| q.iter().cloned())
            .collect();
        let music_albums: Vec<MusicAlbum> = self
            .music_albums
            .read()
            .by_store
            .values()
            .flat_map(|q| q.iter().cloned())
            .collect();
        seal_portable_payload(&ExtensionsSnapshotPayload {
            installed,
            micro_apps,
            bio_profiles,
            paid_dms,
            music_albums,
        })
    }

    fn import_portable_bundle(
        &self,
        bundle: &ExtensionsPortableBundle,
    ) -> Result<ExtensionsRestoreReport, CommerceError> {
        let payload = parse_and_verify_portable_payload(bundle)?;
        let mut installed_restored = 0usize;
        for rec in payload.installed {
            if self
                .install_extension(
                    &rec.slug,
                    InstallExtensionInput {
                        extension_id: rec.extension_id,
                        enabled: Some(rec.enabled),
                    },
                    rec.installed_at_ms,
                )
                .is_ok()
            {
                installed_restored += 1;
            }
        }
        let mut micro_apps_restored = 0usize;
        for app in payload.micro_apps {
            if self.publish_micro_app(app).is_ok() {
                micro_apps_restored += 1;
            }
        }
        let mut bio_profiles_restored = 0usize;
        for bio in payload.bio_profiles {
            if self.save_bio_profile(bio).is_ok() {
                bio_profiles_restored += 1;
            }
        }
        let mut paid_dms_restored = 0usize;
        for dm in payload.paid_dms {
            if self.send_paid_dm(dm).is_ok() {
                paid_dms_restored += 1;
            }
        }
        let mut music_albums_restored = 0usize;
        for alb in payload.music_albums {
            if self.publish_music_album(alb).is_ok() {
                music_albums_restored += 1;
            }
        }
        Ok(ExtensionsRestoreReport {
            schema_version: bundle.schema_version,
            sha256_checksum: bundle.sha256_checksum.clone(),
            installed_restored,
            micro_apps_restored,
            bio_profiles_restored,
            paid_dms_restored,
            music_albums_restored,
        })
    }
}
