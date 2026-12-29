use base64::{Engine, engine::general_purpose::STANDARD};
use windows::{
    Win32::{
        Foundation::{HLOCAL, LocalFree},
        Security::Cryptography::{
            CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData, CryptUnprotectData,
        },
    },
    core::PCWSTR,
};

use crate::core::error::{Error, Result};

const PREFIX: &str = "v2:";

pub fn encrypt(plain: &str) -> Result<String> {
    Ok(format!(
        "{PREFIX}{}",
        STANDARD.encode(protect(plain.as_bytes())?)
    ))
}

pub fn decrypt(sealed: &str) -> Result<String> {
    let encoded = sealed
        .strip_prefix(PREFIX)
        .ok_or_else(|| Error::new("Unknown encryption format"))?;
    let bytes = STANDARD
        .decode(encoded)
        .map_err(|_| Error::new("Encrypted data is damaged"))?;
    String::from_utf8(unprotect(&bytes)?).map_err(|_| Error::new("Encrypted data is damaged"))
}

pub fn protect(plain: &[u8]) -> Result<Vec<u8>> {
    let mut output = CRYPT_INTEGER_BLOB::default();
    unsafe {
        CryptProtectData(
            &blob(plain)?,
            PCWSTR::null(),
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )?;
        Ok(take(output))
    }
}

pub fn unprotect(sealed: &[u8]) -> Result<Vec<u8>> {
    let mut output = CRYPT_INTEGER_BLOB::default();
    unsafe {
        CryptUnprotectData(
            &blob(sealed)?,
            None,
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )?;
        Ok(take(output))
    }
}

fn blob(bytes: &[u8]) -> Result<CRYPT_INTEGER_BLOB> {
    Ok(CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(bytes.len()).map_err(|_| Error::new("Secret is too large"))?,
        pbData: bytes.as_ptr().cast_mut(),
    })
}

unsafe fn take(blob: CRYPT_INTEGER_BLOB) -> Vec<u8> {
    unsafe {
        let bytes = std::slice::from_raw_parts(blob.pbData, blob.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(blob.pbData.cast())));
        bytes
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_and_rejects_damage() {
        let sealed = encrypt("khóa bí mật").unwrap();
        assert!(sealed.starts_with(PREFIX) && !sealed.contains("khóa"));
        assert_eq!(decrypt(&sealed).unwrap(), "khóa bí mật");
        assert!(decrypt("v1:abcd").is_err());
        assert!(decrypt("v2:AAAA").is_err());
    }
}
