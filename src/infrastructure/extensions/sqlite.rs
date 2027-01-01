// [LAYER: INFRASTRUCTURE]
//! Physically Isolated SQLite WAL Persistence for Quarantined Creator Extensions.
//! Opens its OWN dedicated `.extensions.sqlite` file (`0o600`, `WAL`, `secure_delete=ON`) with
//! ZERO shared connections, locks, or tables with `CommerceKernel` — preventing plugin/extension
//! writes from ever contending on checkout, inventory, or double-entry ledger transactions.

use std::path::Path;
use std::sync::Arc;

use parking_lot::Mutex;
use rusqlite::{params, Connection};

use crate::domain::interfaces::{
    BioProfileConfig, CommerceError, ExtensionManifest, ExtensionQuarantineStatus,
    ExtensionsPortableBundle, ExtensionsRestoreReport, IExtensionHub, InstallExtensionInput,
    InstalledExtensionRecord, MicroAppListing, MusicAlbum, PaidDmMessage,
    MAX_EXTENSION_ITEMS_PER_STORE, MAX_INSTALLED_EXTENSIONS_PER_STORE,
};
use crate::infrastructure::extensions::{
    default_verified_directory, parse_and_verify_portable_payload, seal_portable_payload,
    validate_bio_profile, validate_micro_app, validate_music_album, validate_paid_dm,
    ExtensionsSnapshotPayload,
};

const EXT_SCHEMA_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS meow96_ext_installed (
    slug         TEXT NOT NULL,
    extension_id TEXT NOT NULL,
    record_json  TEXT NOT NULL,
    PRIMARY KEY (slug, extension_id)
);

CREATE TABLE IF NOT EXISTS meow96_ext_micro_apps (
    seq         INTEGER PRIMARY KEY AUTOINCREMENT,
    slug        TEXT NOT NULL,
    app_id      TEXT NOT NULL,
    record_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ext_micro_apps_slug ON meow96_ext_micro_apps (slug, seq);

CREATE TABLE IF NOT EXISTS meow96_ext_bio_profiles (
    slug         TEXT PRIMARY KEY,
    profile_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meow96_ext_paid_dms (
    seq         INTEGER PRIMARY KEY AUTOINCREMENT,
    slug        TEXT NOT NULL,
    message_id  TEXT NOT NULL,
    record_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ext_paid_dms_slug ON meow96_ext_paid_dms (slug, seq);

CREATE TABLE IF NOT EXISTS meow96_ext_music_albums (
    seq         INTEGER PRIMARY KEY AUTOINCREMENT,
    slug        TEXT NOT NULL,
    album_id    TEXT NOT NULL,
    record_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ext_music_albums_slug ON meow96_ext_music_albums (slug, seq);
"#;

fn ext_sql_err(ctx: &str, err: rusqlite::Error) -> CommerceError {
    CommerceError::Internal(format!("sqlite extensions {ctx}: {err}"))
}

fn ext_json_err(ctx: &str, err: serde_json::Error) -> CommerceError {
    CommerceError::Internal(format!("sqlite extensions json {ctx}: {err}"))
}

/// Physically isolated SQLite WAL store for quarantined extensions (`0%` lock sharing with core).
#[derive(Clone)]
pub struct SqliteExtensionsStore {
    conn: Arc<Mutex<Connection>>,
}

impl SqliteExtensionsStore {
    pub fn open<P: AsRef<Path>>(path: P) -> Result<Self, CommerceError> {
        let p = path.as_ref();
        if let Some(parent) = p.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent).map_err(|e| {
                    CommerceError::Internal(format!(
                        "sqlite extensions mkdir '{}': {e}",
                        parent.display()
                    ))
                })?;
            }
        }
        let conn = Connection::open(p).map_err(|e| ext_sql_err("open", e))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(p, std::fs::Permissions::from_mode(0o600));
        }
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA secure_delete = ON;
             PRAGMA busy_timeout = 5000;",
        )
        .map_err(|e| ext_sql_err("pragma", e))?;
        conn.execute_batch(EXT_SCHEMA_SQL)
            .map_err(|e| ext_sql_err("schema", e))?;
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
        })
    }

    fn trim_fifo(conn: &Connection, table: &str, slug: &str) -> Result<(), CommerceError> {
        let sql = format!(
            "DELETE FROM {table} WHERE slug = ?1 AND seq NOT IN (
                 SELECT seq FROM {table} WHERE slug = ?1 ORDER BY seq DESC LIMIT ?2
             )"
        );
        conn.execute(&sql, params![slug, MAX_EXTENSION_ITEMS_PER_STORE as i64])
            .map_err(|e| ext_sql_err("trim fifo", e))?;
        Ok(())
    }

    fn count_table(&self, table: &str) -> usize {
        let conn = self.conn.lock();
        let sql = format!("SELECT COUNT(*) FROM {table}");
        conn.query_row(&sql, [], |r| r.get::<_, i64>(0))
            .unwrap_or(0)
            .max(0) as usize
    }
}

impl IExtensionHub for SqliteExtensionsStore {
    fn quarantine_status(&self) -> ExtensionQuarantineStatus {
        ExtensionQuarantineStatus {
            isolated: true,
            coupled_to_commerce_kernel: false,
            features: vec![
                "micro-apps-games".to_string(),
                "linktree-nfc".to_string(),
                "paid-dms".to_string(),
                "music-streaming".to_string(),
            ],
            micro_apps_count: self.count_table("meow96_ext_micro_apps"),
            linktree_profiles_count: self.count_table("meow96_ext_bio_profiles"),
            paid_dms_count: self.count_table("meow96_ext_paid_dms"),
            music_albums_count: self.count_table("meow96_ext_music_albums"),
            max_items_per_store: MAX_EXTENSION_ITEMS_PER_STORE,
        }
    }

    fn list_micro_apps(&self, slug: &str) -> Vec<MicroAppListing> {
        let conn = self.conn.lock();
        let Ok(mut stmt) = conn.prepare(
            "SELECT record_json FROM meow96_ext_micro_apps WHERE slug = ?1 ORDER BY seq ASC",
        ) else {
            return Vec::new();
        };
        let Ok(rows) = stmt.query_map(params![slug], |r| r.get::<_, String>(0)) else {
            return Vec::new();
        };
        rows.flatten()
            .filter_map(|j| serde_json::from_str(&j).ok())
            .collect()
    }

    fn publish_micro_app(
        &self,
        listing: MicroAppListing,
    ) -> Result<MicroAppListing, CommerceError> {
        validate_micro_app(&listing)?;
        let json = serde_json::to_string(&listing).map_err(|e| ext_json_err("micro_app", e))?;
        let conn = self.conn.lock();
        conn.execute(
            "INSERT INTO meow96_ext_micro_apps (slug, app_id, record_json) VALUES (?1, ?2, ?3)",
            params![listing.slug, listing.app_id, json],
        )
        .map_err(|e| ext_sql_err("insert micro_app", e))?;
        Self::trim_fifo(&conn, "meow96_ext_micro_apps", &listing.slug)?;
        Ok(listing)
    }

    fn get_bio_profile(&self, slug: &str) -> Option<BioProfileConfig> {
        let conn = self.conn.lock();
        conn.query_row(
            "SELECT profile_json FROM meow96_ext_bio_profiles WHERE slug = ?1",
            params![slug],
            |r| r.get::<_, String>(0),
        )
        .ok()
        .and_then(|j| serde_json::from_str(&j).ok())
    }

    fn save_bio_profile(
        &self,
        config: BioProfileConfig,
    ) -> Result<BioProfileConfig, CommerceError> {
        validate_bio_profile(&config)?;
        let json = serde_json::to_string(&config).map_err(|e| ext_json_err("bio_profile", e))?;
        let conn = self.conn.lock();
        conn.execute(
            "INSERT INTO meow96_ext_bio_profiles (slug, profile_json) VALUES (?1, ?2)
             ON CONFLICT(slug) DO UPDATE SET profile_json = excluded.profile_json",
            params![config.slug, json],
        )
        .map_err(|e| ext_sql_err("upsert bio_profile", e))?;
        Ok(config)
    }

    fn list_paid_dms(&self, slug: &str) -> Vec<PaidDmMessage> {
        let conn = self.conn.lock();
        let Ok(mut stmt) = conn.prepare(
            "SELECT record_json FROM meow96_ext_paid_dms WHERE slug = ?1 ORDER BY seq ASC",
        ) else {
            return Vec::new();
        };
        let Ok(rows) = stmt.query_map(params![slug], |r| r.get::<_, String>(0)) else {
            return Vec::new();
        };
        rows.flatten()
            .filter_map(|j| serde_json::from_str(&j).ok())
            .collect()
    }

    fn send_paid_dm(&self, message: PaidDmMessage) -> Result<PaidDmMessage, CommerceError> {
        validate_paid_dm(&message)?;
        let json = serde_json::to_string(&message).map_err(|e| ext_json_err("paid_dm", e))?;
        let conn = self.conn.lock();
        conn.execute(
            "INSERT INTO meow96_ext_paid_dms (slug, message_id, record_json) VALUES (?1, ?2, ?3)",
            params![message.slug, message.message_id, json],
        )
        .map_err(|e| ext_sql_err("insert paid_dm", e))?;
        Self::trim_fifo(&conn, "meow96_ext_paid_dms", &message.slug)?;
        Ok(message)
    }

    fn list_music_albums(&self, slug: &str) -> Vec<MusicAlbum> {
        let conn = self.conn.lock();
        let Ok(mut stmt) = conn.prepare(
            "SELECT record_json FROM meow96_ext_music_albums WHERE slug = ?1 ORDER BY seq ASC",
        ) else {
            return Vec::new();
        };
        let Ok(rows) = stmt.query_map(params![slug], |r| r.get::<_, String>(0)) else {
            return Vec::new();
        };
        rows.flatten()
            .filter_map(|j| serde_json::from_str(&j).ok())
            .collect()
    }

    fn publish_music_album(&self, album: MusicAlbum) -> Result<MusicAlbum, CommerceError> {
        validate_music_album(&album)?;
        let json = serde_json::to_string(&album).map_err(|e| ext_json_err("music_album", e))?;
        let conn = self.conn.lock();
        conn.execute(
            "INSERT INTO meow96_ext_music_albums (slug, album_id, record_json) VALUES (?1, ?2, ?3)",
            params![album.slug, album.album_id, json],
        )
        .map_err(|e| ext_sql_err("insert music_album", e))?;
        Self::trim_fifo(&conn, "meow96_ext_music_albums", &album.slug)?;
        Ok(album)
    }

    fn list_directory(&self) -> Vec<ExtensionManifest> {
        default_verified_directory()
    }

    fn list_installed(&self, slug: &str) -> Vec<InstalledExtensionRecord> {
        let conn = self.conn.lock();
        let Ok(mut stmt) = conn.prepare(
            "SELECT record_json FROM meow96_ext_installed WHERE slug = ?1 ORDER BY extension_id ASC",
        ) else {
            return Vec::new();
        };
        let Ok(rows) = stmt.query_map(params![slug], |r| r.get::<_, String>(0)) else {
            return Vec::new();
        };
        rows.flatten()
            .filter_map(|j| serde_json::from_str(&j).ok())
            .collect()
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
        let json = serde_json::to_string(&record).map_err(|e| ext_json_err("installed", e))?;
        let conn = self.conn.lock();
        let exists: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM meow96_ext_installed WHERE slug = ?1 AND extension_id = ?2",
                params![clean_slug, record.extension_id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if exists == 0 {
            let total: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM meow96_ext_installed WHERE slug = ?1",
                    params![clean_slug],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            if total as usize >= MAX_INSTALLED_EXTENSIONS_PER_STORE {
                return Err(CommerceError::BadRequest(format!(
                    "store exceeds max {MAX_INSTALLED_EXTENSIONS_PER_STORE} installed extensions"
                )));
            }
        }
        conn.execute(
            "INSERT INTO meow96_ext_installed (slug, extension_id, record_json) VALUES (?1, ?2, ?3)
             ON CONFLICT(slug, extension_id) DO UPDATE SET record_json = excluded.record_json",
            params![clean_slug, record.extension_id, json],
        )
        .map_err(|e| ext_sql_err("upsert installed", e))?;
        Ok(record)
    }

    fn uninstall_extension(&self, slug: &str, extension_id: &str) -> Result<bool, CommerceError> {
        let clean_slug = slug.trim();
        let clean_id = extension_id.trim();
        if clean_slug.is_empty() || clean_id.is_empty() {
            return Err(CommerceError::BadRequest(
                "uninstalling an extension requires non-empty slug and extension_id".into(),
            ));
        }
        let conn = self.conn.lock();
        let changed = conn
            .execute(
                "DELETE FROM meow96_ext_installed WHERE slug = ?1 AND extension_id = ?2",
                params![clean_slug, clean_id],
            )
            .map_err(|e| ext_sql_err("delete installed", e))?;
        Ok(changed > 0)
    }

    fn export_portable_bundle(&self) -> Result<ExtensionsPortableBundle, CommerceError> {
        let conn = self.conn.lock();
        let read_all = |sql: &str| -> Vec<String> {
            let Ok(mut stmt) = conn.prepare(sql) else {
                return Vec::new();
            };
            let Ok(rows) = stmt.query_map([], |r| r.get::<_, String>(0)) else {
                return Vec::new();
            };
            rows.flatten().collect()
        };
        let payload = ExtensionsSnapshotPayload {
            installed: read_all(
                "SELECT record_json FROM meow96_ext_installed ORDER BY slug, extension_id",
            )
            .into_iter()
            .filter_map(|j| serde_json::from_str(&j).ok())
            .collect(),
            micro_apps: read_all("SELECT record_json FROM meow96_ext_micro_apps ORDER BY seq ASC")
                .into_iter()
                .filter_map(|j| serde_json::from_str(&j).ok())
                .collect(),
            bio_profiles: read_all(
                "SELECT profile_json FROM meow96_ext_bio_profiles ORDER BY slug ASC",
            )
            .into_iter()
            .filter_map(|j| serde_json::from_str(&j).ok())
            .collect(),
            paid_dms: read_all("SELECT record_json FROM meow96_ext_paid_dms ORDER BY seq ASC")
                .into_iter()
                .filter_map(|j| serde_json::from_str(&j).ok())
                .collect(),
            music_albums: read_all(
                "SELECT record_json FROM meow96_ext_music_albums ORDER BY seq ASC",
            )
            .into_iter()
            .filter_map(|j| serde_json::from_str(&j).ok())
            .collect(),
        };
        seal_portable_payload(&payload)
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
