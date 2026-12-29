use std::{collections::HashMap, future::Future};

use base64::{Engine, engine::general_purpose::STANDARD};
use minisign_verify::{PublicKey, Signature};
use reqwest::Client;
use semver::Version;
use serde::Deserialize;

const PLATFORM: &str = "windows-x86_64";
const VERSION_FIELD: &str = "version:";
const MAX_INSTALLER_BYTES: u64 = 200 * 1024 * 1024;

#[derive(Debug, PartialEq)]
pub enum Failure {
    Network(String),
    Slow,
    Untrusted(String),
    Broken(String),
}

impl From<reqwest::Error> for Failure {
    fn from(error: reqwest::Error) -> Self {
        if error.is_timeout() {
            Self::Slow
        } else {
            Self::Network(error.without_url().to_string())
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
struct Download {
    url: String,
    signature: String,
}

#[derive(Debug, Deserialize)]
struct Manifest {
    version: Version,
    platforms: HashMap<String, Download>,
}

#[derive(Debug, Clone)]
pub struct Release {
    pub version: Version,
    download: Download,
}

impl Manifest {
    fn newer_than(mut self, installed: &Version) -> Result<Option<Release>, Failure> {
        if self.version <= *installed {
            return Ok(None);
        }
        let download = self
            .platforms
            .remove(PLATFORM)
            .ok_or_else(|| Failure::Broken(format!("{PLATFORM} is missing")))?;
        Ok(Some(Release {
            version: self.version,
            download,
        }))
    }
}

pub async fn find(
    client: &Client,
    endpoint: &str,
    installed: &Version,
) -> Result<Option<Release>, Failure> {
    let manifest: Manifest = client
        .get(endpoint)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await
        .map_err(|error| Failure::Broken(error.without_url().to_string()))?;
    manifest.newer_than(installed)
}

impl Release {
    pub fn download<'a>(
        &'a self,
        client: &'a Client,
        mut on_progress: impl FnMut(u64, u64) + 'a,
    ) -> impl Future<Output = Result<Vec<u8>, Failure>> + 'a {
        async move {
            let mut response = client
                .get(&self.download.url)
                .send()
                .await?
                .error_for_status()?;
            let total = response.content_length().unwrap_or_default();
            let mut installer = Vec::new();
            while let Some(chunk) = response.chunk().await? {
                installer.extend_from_slice(&chunk);
                let received = installer.len() as u64;
                if received > MAX_INSTALLER_BYTES {
                    return Err(Failure::Broken("The installer is too large".into()));
                }
                on_progress(received, total);
            }
            Ok(installer)
        }
    }

    pub fn verify(&self, installer: &[u8], public_key: &str) -> Result<(), Failure> {
        let untrusted = |error: String| Failure::Untrusted(error);
        let key = PublicKey::decode(&decode_text(public_key)?)
            .map_err(|error| untrusted(error.to_string()))?;
        let signature = Signature::decode(&decode_text(&self.download.signature)?)
            .map_err(|error| untrusted(error.to_string()))?;
        key.verify(installer, &signature, false)
            .map_err(|error| untrusted(error.to_string()))?;
        match signed_version(signature.trusted_comment()) {
            Some(version) if version == self.version => Ok(()),
            version => Err(untrusted(format!(
                "Announced {} but signed {version:?}",
                self.version
            ))),
        }
    }
}

fn decode_text(encoded: &str) -> Result<String, Failure> {
    STANDARD
        .decode(encoded.trim())
        .ok()
        .and_then(|bytes| String::from_utf8(bytes).ok())
        .ok_or_else(|| Failure::Untrusted("The signature is not readable".into()))
}

fn signed_version(comment: &str) -> Option<Version> {
    comment
        .split_whitespace()
        .find_map(|field| field.strip_prefix(VERSION_FIELD))
        .and_then(|version| Version::parse(version).ok())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn manifest(version: &str, platform: &str) -> Manifest {
        serde_json::from_value(json!({
            "version": version,
            "notes": "",
            "platforms": { platform: { "url": "https://x/setup.exe", "signature": "c2ln" } },
        }))
        .unwrap()
    }

    #[test]
    fn offers_only_newer_versions() {
        let installed = Version::new(2, 0, 0);
        let newer = |version: &str| manifest(version, PLATFORM).newer_than(&installed);
        assert_eq!(
            newer("2.0.1").unwrap().unwrap().version,
            Version::new(2, 0, 1)
        );
        assert!(newer("2.0.0").unwrap().is_none());
        assert!(newer("2.0.0-beta.1").unwrap().is_none());
        assert!(newer("1.9.6").unwrap().is_none());
        let elsewhere = manifest("2.0.1", "linux-x86_64").newer_than(&installed);
        assert!(matches!(elsewhere, Err(Failure::Broken(_))));
    }

    #[test]
    fn reads_the_version_that_was_signed() {
        let comment = "timestamp:1\tfile:setup.exe\tversion:2.0.1";
        assert_eq!(signed_version(comment), Some(Version::new(2, 0, 1)));
        assert_eq!(signed_version("timestamp:1\tfile:setup.exe"), None);
        assert_eq!(signed_version("version:latest"), None);
    }

    #[test]
    fn refuses_unsigned_installers() {
        let release = manifest("2.0.1", PLATFORM)
            .newer_than(&Version::new(2, 0, 0))
            .unwrap()
            .unwrap();
        let result = release.verify(b"installer", "");
        assert!(matches!(result, Err(Failure::Untrusted(_))));
    }
}
