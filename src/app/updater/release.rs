use minisign_verify::{PublicKey, Signature};
use reqwest::Client;
use semver::Version;
use serde::Deserialize;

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
pub struct Release {
    pub version: Version,
    url: String,
    signature: String,
}

pub async fn find(
    client: &Client,
    endpoint: &str,
    installed: &Version,
) -> Result<Option<Release>, Failure> {
    let release: Release = client
        .get(endpoint)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await
        .map_err(|error| Failure::Broken(error.without_url().to_string()))?;
    Ok((release.version > *installed).then_some(release))
}

impl Release {
    pub async fn download(
        &self,
        client: &Client,
        mut on_progress: impl FnMut(u64, u64),
    ) -> Result<Vec<u8>, Failure> {
        let mut response = client.get(&self.url).send().await?.error_for_status()?;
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

    pub fn verify(&self, installer: &[u8], public_key: &str) -> Result<(), Failure> {
        let untrusted = |error: minisign_verify::Error| Failure::Untrusted(error.to_string());
        let key = PublicKey::decode(public_key).map_err(untrusted)?;
        let signature = Signature::decode(&self.signature).map_err(untrusted)?;
        key.verify(installer, &signature, false)
            .map_err(untrusted)?;
        match signed_version(signature.trusted_comment()) {
            Some(version) if version == self.version => Ok(()),
            version => Err(Failure::Untrusted(format!(
                "Announced {} but signed {version:?}",
                self.version
            ))),
        }
    }
}

fn signed_version(comment: &str) -> Option<Version> {
    comment
        .split_whitespace()
        .find_map(|field| field.strip_prefix(VERSION_FIELD))
        .and_then(|version| Version::parse(version).ok())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::golden;

    fn release() -> Release {
        let release = golden::load("update-release")["release"].take();
        serde_json::from_value(release).unwrap()
    }

    fn public_key() -> String {
        golden::load("update-release")["publicKey"]
            .as_str()
            .unwrap()
            .to_owned()
    }

    #[test]
    fn accepts_what_the_release_script_signed() {
        assert_eq!(release().verify(b"installer", &public_key()), Ok(()));
    }

    #[test]
    fn refuses_installers_that_were_not_signed_for_this_version() {
        let is_refused = |release: Release, installer: &[u8], key: &str| {
            matches!(release.verify(installer, key), Err(Failure::Untrusted(_)))
        };
        assert!(is_refused(release(), b"changed", &public_key()));
        assert!(is_refused(release(), b"installer", ""));
        let renamed = Release {
            version: Version::new(9, 0, 0),
            ..release()
        };
        assert!(is_refused(renamed, b"installer", &public_key()));
        let unsigned = Release {
            signature: String::new(),
            ..release()
        };
        assert!(is_refused(unsigned, b"installer", &public_key()));
    }

    #[test]
    fn reads_the_version_that_was_signed() {
        let comment = "timestamp:1\tfile:setup.exe\tversion:2.0.1";
        assert_eq!(signed_version(comment), Some(Version::new(2, 0, 1)));
        assert_eq!(signed_version("timestamp:1\tfile:setup.exe"), None);
        assert_eq!(signed_version("version:latest"), None);
    }
}
