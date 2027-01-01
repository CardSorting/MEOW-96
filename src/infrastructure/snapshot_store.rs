// [LAYER: INFRASTRUCTURE]
//! Atomic, Crash-Safe, SHA-256-Verified File Snapshot Store implementing `IDurableSnapshotStore`.

use std::fs::{self, OpenOptions};
use std::io::Write;
#[cfg(unix)]
use std::os::unix::fs::OpenOptionsExt;
use std::path::PathBuf;

use uuid::Uuid;

use crate::domain::interfaces::{CommerceError, DurableSnapshotEnvelope, IDurableSnapshotStore};
use crate::plumbing::crypto::{constant_time_eq, sha256_hex};

const MAX_SNAPSHOT_BYTES: u64 = 64 * 1024 * 1024; // 64 MiB anti-OOM read ceiling

/// Crash-safe file-backed durable snapshot store using `write (0o600) -> sync_all -> atomic rename`
/// and bounded, constant-time SHA-256 integrity verification on restore.
#[derive(Debug, Clone)]
pub struct FileSnapshotStore {
    path: PathBuf,
}

impl FileSnapshotStore {
    pub fn new(path: impl Into<PathBuf>) -> Self {
        Self { path: path.into() }
    }
}

impl IDurableSnapshotStore for FileSnapshotStore {
    fn write_snapshot(&self, envelope: &DurableSnapshotEnvelope) -> Result<(), CommerceError> {
        let expected = sha256_hex(envelope.payload_json.as_bytes());
        if !constant_time_eq(expected.as_bytes(), envelope.sha256_checksum.as_bytes()) {
            return Err(CommerceError::InvariantViolation(
                "snapshot checksum mismatch prior to write".to_string(),
            ));
        }
        if let Some(parent) = self.path.parent() {
            if !parent.as_os_str().is_empty() {
                fs::create_dir_all(parent).map_err(|e| {
                    CommerceError::Internal(format!("create snapshot dir failed: {e}"))
                })?;
            }
        }
        let bytes = serde_json::to_vec(envelope)
            .map_err(|e| CommerceError::Internal(format!("serialize snapshot failed: {e}")))?;
        let tmp_path = self.path.with_extension(format!(
            "tmp.{}.{}",
            std::process::id(),
            Uuid::new_v4().simple()
        ));
        {
            let mut opts = OpenOptions::new();
            opts.create_new(true).write(true);
            #[cfg(unix)]
            opts.mode(0o600);
            let mut file = opts
                .open(&tmp_path)
                .map_err(|e| CommerceError::Internal(format!("open temp snapshot failed: {e}")))?;
            file.write_all(&bytes)
                .map_err(|e| CommerceError::Internal(format!("write temp snapshot failed: {e}")))?;
            file.sync_all()
                .map_err(|e| CommerceError::Internal(format!("fsync temp snapshot failed: {e}")))?;
        }
        fs::rename(&tmp_path, &self.path)
            .map_err(|e| CommerceError::Internal(format!("atomic rename snapshot failed: {e}")))?;
        Ok(())
    }

    fn read_snapshot(&self) -> Result<Option<DurableSnapshotEnvelope>, CommerceError> {
        if !self.path.exists() {
            return Ok(None);
        }
        let meta = fs::metadata(&self.path)
            .map_err(|e| CommerceError::Internal(format!("stat snapshot failed: {e}")))?;
        if meta.len() > MAX_SNAPSHOT_BYTES {
            return Err(CommerceError::InvariantViolation(format!(
                "snapshot file exceeds maximum safe size ({} > {MAX_SNAPSHOT_BYTES} bytes)",
                meta.len()
            )));
        }
        let bytes = fs::read(&self.path)
            .map_err(|e| CommerceError::Internal(format!("read snapshot failed: {e}")))?;
        let envelope: DurableSnapshotEnvelope = serde_json::from_slice(&bytes).map_err(|e| {
            CommerceError::InvariantViolation(format!("corrupt snapshot json: {e}"))
        })?;
        let actual = sha256_hex(envelope.payload_json.as_bytes());
        if !constant_time_eq(actual.as_bytes(), envelope.sha256_checksum.as_bytes()) {
            return Err(CommerceError::InvariantViolation(
                "snapshot SHA-256 integrity verification failed (bit-rot or tampering detected)"
                    .to_string(),
            ));
        }
        Ok(Some(envelope))
    }
}
