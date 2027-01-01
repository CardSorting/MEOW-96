// [LAYER: DOMAIN]
//! Quarantined Creator Extensions Domain (0% I/O, zero coupling to core commerce passes).
//! Contains pure models and trait contracts for Micro-Apps/Games, Linktree NFC (Link-in-Bio),
//! Paid DMs, and Music Streaming so they remain independently maintainable and never share
//! locks, pools, or hot paths with cart, inventory, checkout, or double-entry ledger passes.

use serde::{Deserialize, Serialize};

use crate::domain::error::CommerceError;

/// Bounded per-tenant item cap for quarantined extension stores.
pub const MAX_EXTENSION_ITEMS_PER_STORE: usize = 64;
/// Bounded maximum installed extensions per storefront.
pub const MAX_INSTALLED_EXTENSIONS_PER_STORE: usize = 32;
/// Bounded bio link cap matching storefront Link-in-Bio contract.
pub const MAX_BIO_LINKS: usize = 24;
/// Maximum NFC NDEF URL payload bytes.
pub const MAX_NFC_NDEF_BYTES: usize = 256;

/// Explicit capability scope granted to a quarantined extension (never core checkout/ledger).
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ExtensionCapability {
    StorefrontEmbed,
    BioNfc,
    CreatorInbox,
    MediaStreaming,
    ThemeOverlay,
    WebhookConsumer,
    AnalyticsExport,
}

/// Verification tier for extensions in the MEOW96 Quarantined Directory.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ExtensionTrustTier {
    FirstPartyVerified,
    CommunityAudited,
}

/// Declarative, integrity-hashed manifest for an extension in the Quarantined Directory.
/// Unlike legacy PHP CMS plugins, extensions declare explicit capability scopes and are
/// structurally barred from touching checkout locks, inventory stripes, payments, or ledgers.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ExtensionManifest {
    pub extension_id: String,
    pub name: String,
    pub category: String,
    pub version: String,
    pub summary: String,
    pub trust_tier: ExtensionTrustTier,
    pub capabilities: Vec<ExtensionCapability>,
    pub forbidden_surfaces: Vec<String>,
    pub api_prefix: String,
    pub zero_kernel_coupling: bool,
    pub sha256_manifest_digest: String,
}

/// Per-store installed extension activation record.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct InstalledExtensionRecord {
    pub slug: String,
    pub extension_id: String,
    pub version: String,
    pub enabled: bool,
    pub granted_capabilities: Vec<ExtensionCapability>,
    pub installed_at_ms: u64,
}

/// Request payload for installing/activating a directory extension on a storefront.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct InstallExtensionInput {
    pub extension_id: String,
    #[serde(default)]
    pub enabled: Option<bool>,
}

/// SHA-256-sealed portable bundle carrying quarantined extension state across `.org` <-> `.com`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ExtensionsPortableBundle {
    pub schema_version: u32,
    pub sha256_checksum: String,
    pub payload_json: String,
}

/// Post-import report proving isolated extension state restoration.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ExtensionsRestoreReport {
    pub schema_version: u32,
    pub sha256_checksum: String,
    pub installed_restored: usize,
    pub micro_apps_restored: usize,
    pub bio_profiles_restored: usize,
    pub paid_dms_restored: usize,
    pub music_albums_restored: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct MicroAppListing {
    pub app_id: String,
    pub slug: String,
    pub title: String,
    pub runtime: String,
    pub version: String,
    pub entry_url: String,
    pub free_demo: bool,
    pub published_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BioLinkItem {
    pub id: String,
    pub label: String,
    pub url: String,
    pub nfc_enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BioProfileConfig {
    pub slug: String,
    pub display_title: String,
    pub nfc_tap_url: String,
    pub links: Vec<BioLinkItem>,
    pub updated_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PaidDmMessage {
    pub message_id: String,
    pub slug: String,
    pub sender_handle: String,
    pub recipient_handle: String,
    pub body: String,
    pub fee_minor: i64,
    pub currency: String,
    pub created_at_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct MusicTrack {
    pub track_id: String,
    pub title: String,
    pub duration_sec: u32,
    pub preview_sec: u32,
    pub stream_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct MusicAlbum {
    pub album_id: String,
    pub slug: String,
    pub title: String,
    pub artist: String,
    pub tracks: Vec<MusicTrack>,
    pub published_at_ms: u64,
}

/// Transparent runtime quarantine report proving zero coupling to critical commerce passes.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ExtensionQuarantineStatus {
    pub isolated: bool,
    pub coupled_to_commerce_kernel: bool,
    pub features: Vec<String>,
    pub micro_apps_count: usize,
    pub linktree_profiles_count: usize,
    pub paid_dms_count: usize,
    pub music_albums_count: usize,
    pub max_items_per_store: usize,
}

/// Trait boundary isolating quarantined creator extension storage from core and UI.
pub trait IExtensionHub: Send + Sync {
    fn quarantine_status(&self) -> ExtensionQuarantineStatus;

    fn list_micro_apps(&self, slug: &str) -> Vec<MicroAppListing>;
    fn publish_micro_app(&self, listing: MicroAppListing)
        -> Result<MicroAppListing, CommerceError>;

    fn get_bio_profile(&self, slug: &str) -> Option<BioProfileConfig>;
    fn save_bio_profile(&self, config: BioProfileConfig)
        -> Result<BioProfileConfig, CommerceError>;

    fn list_paid_dms(&self, slug: &str) -> Vec<PaidDmMessage>;
    fn send_paid_dm(&self, message: PaidDmMessage) -> Result<PaidDmMessage, CommerceError>;

    fn list_music_albums(&self, slug: &str) -> Vec<MusicAlbum>;
    fn publish_music_album(&self, album: MusicAlbum) -> Result<MusicAlbum, CommerceError>;

    fn list_directory(&self) -> Vec<ExtensionManifest>;
    fn list_installed(&self, slug: &str) -> Vec<InstalledExtensionRecord>;
    fn install_extension(
        &self,
        slug: &str,
        input: InstallExtensionInput,
        now_ms: u64,
    ) -> Result<InstalledExtensionRecord, CommerceError>;
    fn uninstall_extension(&self, slug: &str, extension_id: &str) -> Result<bool, CommerceError>;

    fn export_portable_bundle(&self) -> Result<ExtensionsPortableBundle, CommerceError>;
    fn import_portable_bundle(
        &self,
        bundle: &ExtensionsPortableBundle,
    ) -> Result<ExtensionsRestoreReport, CommerceError>;
}
