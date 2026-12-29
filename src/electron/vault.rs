use std::fs;

use aes_gcm::{Aes256Gcm, KeyInit, Nonce, aead::Aead};
use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::Value;
use windows::{
    Win32::{
        Foundation::ERROR_NOT_FOUND,
        Security::Credentials::{CRED_TYPE_GENERIC, CREDENTIALW, CredDeleteW, CredFree, CredReadW},
    },
    core::HSTRING,
};

use super::profile::Profile;
use crate::{
    core::error::{Error, Result},
    storage::{
        json_file::{self, Backup},
        secret,
    },
    uneti::cookies::Cookie,
};

const SEALED_PREFIX: &str = "v1:";
const KEY_PREFIX: &[u8] = b"DPAPI";
const CIPHER_VERSION: &[u8] = b"v10";
const NONCE_BYTES: usize = 12;

pub struct Vault {
    cipher: Result<Aes256Gcm>,
}

fn damaged() -> Error {
    Error::new("Encrypted data is damaged")
}

impl Vault {
    pub fn open(profile: &Profile) -> Self {
        Self {
            cipher: read_cipher(profile),
        }
    }

    pub fn decrypt(&self, sealed: &str) -> Result<String> {
        let sealed = sealed
            .strip_prefix(SEALED_PREFIX)
            .ok_or_else(|| Error::new("Unknown encryption format"))?;
        let sealed = STANDARD.decode(sealed).map_err(|_| damaged())?;
        let (nonce, text) = sealed
            .strip_prefix(CIPHER_VERSION)
            .and_then(|sealed| sealed.split_at_checked(NONCE_BYTES))
            .ok_or_else(damaged)?;
        let nonce = Nonce::try_from(nonce).map_err(|_| damaged())?;
        let cipher = self.cipher.as_ref().map_err(Clone::clone)?;
        let plain = cipher.decrypt(&nonce, text).map_err(|_| damaged())?;
        String::from_utf8(plain).map_err(|_| damaged())
    }

    pub fn cookies(&self, profile: &Profile) -> Result<Vec<Cookie>> {
        let saved = match profile.cookies_target().map(read_credential) {
            Some(Ok(Some(saved))) => saved,
            Some(Err(error)) => return Err(error),
            _ => {
                let sealed = fs::read_to_string(profile.store_file("cookies.json"))?;
                self.decrypt(&sealed)?
            }
        };
        Ok(serde_json::from_str(&saved)?)
    }
}

fn read_cipher(profile: &Profile) -> Result<Aes256Gcm> {
    let state = json_file::read(&profile.path("Local State"), Backup::None)?.unwrap_or(Value::Null);
    let sealed = state["os_crypt"]["encrypted_key"]
        .as_str()
        .and_then(|key| STANDARD.decode(key).ok())
        .ok_or_else(|| Error::new("The old encryption key is missing"))?;
    let sealed = sealed.strip_prefix(KEY_PREFIX).ok_or_else(damaged)?;
    Aes256Gcm::new_from_slice(&secret::unprotect(sealed)?).map_err(|_| damaged())
}

fn read_credential(target: &str) -> Result<Option<String>> {
    let mut credential: *mut CREDENTIALW = std::ptr::null_mut();
    let bytes = unsafe {
        match CredReadW(
            &HSTRING::from(target),
            CRED_TYPE_GENERIC,
            None,
            &mut credential,
        ) {
            Err(error) if error.code() == ERROR_NOT_FOUND.to_hresult() => return Ok(None),
            result => result?,
        }
        let saved = &*credential;
        let bytes =
            std::slice::from_raw_parts(saved.CredentialBlob, saved.CredentialBlobSize as usize)
                .to_vec();
        CredFree(credential.cast());
        bytes
    };
    String::from_utf8(bytes).map(Some).map_err(|_| damaged())
}

pub fn forget_credential(target: &str) -> Result<()> {
    match unsafe { CredDeleteW(&HSTRING::from(target), CRED_TYPE_GENERIC, None) } {
        Err(error) if error.code() != ERROR_NOT_FOUND.to_hresult() => Err(error.into()),
        _ => Ok(()),
    }
}
