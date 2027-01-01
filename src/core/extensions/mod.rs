// [LAYER: CORE]
//! Quarantined Creator Extensions Coordinator.
//! Depends strictly on `domain::extensions::IExtensionHub` and has ZERO references to
//! `CommerceKernel`, inventory locks, checkout admission, or SQLite WAL commerce pools.

use std::sync::Arc;

use crate::domain::interfaces::{
    BioProfileConfig, CommerceError, ExtensionManifest, ExtensionQuarantineStatus,
    ExtensionsPortableBundle, ExtensionsRestoreReport, IExtensionHub, InstallExtensionInput,
    InstalledExtensionRecord, MicroAppListing, MusicAlbum, PaidDmMessage,
};

#[derive(Clone)]
pub struct ExtensionCoordinator {
    hub: Arc<dyn IExtensionHub>,
}

impl ExtensionCoordinator {
    pub fn new(hub: Arc<dyn IExtensionHub>) -> Self {
        Self { hub }
    }

    pub fn status(&self) -> ExtensionQuarantineStatus {
        self.hub.quarantine_status()
    }

    pub fn list_directory(&self, category: Option<&str>) -> Vec<ExtensionManifest> {
        let all = self.hub.list_directory();
        match category.map(str::trim).filter(|c| !c.is_empty()) {
            Some(cat) => all
                .into_iter()
                .filter(|m| m.category.eq_ignore_ascii_case(cat))
                .collect(),
            None => all,
        }
    }

    pub fn list_installed(&self, slug: &str) -> Vec<InstalledExtensionRecord> {
        self.hub.list_installed(slug)
    }

    pub fn install_extension(
        &self,
        slug: &str,
        input: InstallExtensionInput,
        now_ms: u64,
    ) -> Result<InstalledExtensionRecord, CommerceError> {
        self.hub.install_extension(slug, input, now_ms)
    }

    pub fn uninstall_extension(
        &self,
        slug: &str,
        extension_id: &str,
    ) -> Result<bool, CommerceError> {
        self.hub.uninstall_extension(slug, extension_id)
    }

    pub fn list_micro_apps(&self, slug: &str) -> Vec<MicroAppListing> {
        self.hub.list_micro_apps(slug)
    }

    pub fn publish_micro_app(
        &self,
        listing: MicroAppListing,
    ) -> Result<MicroAppListing, CommerceError> {
        self.hub.publish_micro_app(listing)
    }

    pub fn get_bio_profile(&self, slug: &str) -> Option<BioProfileConfig> {
        self.hub.get_bio_profile(slug)
    }

    pub fn save_bio_profile(
        &self,
        config: BioProfileConfig,
    ) -> Result<BioProfileConfig, CommerceError> {
        self.hub.save_bio_profile(config)
    }

    pub fn list_paid_dms(&self, slug: &str) -> Vec<PaidDmMessage> {
        self.hub.list_paid_dms(slug)
    }

    pub fn send_paid_dm(&self, message: PaidDmMessage) -> Result<PaidDmMessage, CommerceError> {
        self.hub.send_paid_dm(message)
    }

    pub fn list_music_albums(&self, slug: &str) -> Vec<MusicAlbum> {
        self.hub.list_music_albums(slug)
    }

    pub fn publish_music_album(&self, album: MusicAlbum) -> Result<MusicAlbum, CommerceError> {
        self.hub.publish_music_album(album)
    }

    pub fn export_portable_bundle(&self) -> Result<ExtensionsPortableBundle, CommerceError> {
        self.hub.export_portable_bundle()
    }

    pub fn import_portable_bundle(
        &self,
        bundle: &ExtensionsPortableBundle,
    ) -> Result<ExtensionsRestoreReport, CommerceError> {
        self.hub.import_portable_bundle(bundle)
    }
}
