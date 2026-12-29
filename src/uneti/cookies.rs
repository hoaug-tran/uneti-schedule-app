use std::{
    fs,
    io::ErrorKind,
    path::PathBuf,
    sync::{Mutex, PoisonError},
};

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{
    core::{
        date,
        error::{Error, Result},
        logger,
    },
    storage::{json_file, secret},
};

pub const UNETI_DOMAIN: &str = "uneti.edu.vn";
pub const ACCESS_TOKEN: &str = "access_token";
const JWT_PARTS: usize = 3;
const MS_PER_SECOND: f64 = 1000.0;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Cookie {
    pub name: String,
    pub value: String,
    #[serde(default)]
    pub domain: Option<String>,
    #[serde(default)]
    pub expiration_date: Option<f64>,
}

impl Cookie {
    fn is_usable(&self, now: f64) -> bool {
        let token_expiry = jwt_expiry(&self.value);
        let is_missing_token = self.name == ACCESS_TOKEN && token_expiry.is_none();
        !self.name.is_empty()
            && !self.value.is_empty()
            && !is_missing_token
            && self.domain.as_deref().is_none_or(is_uneti_domain)
            && token_expiry
                .or(self.expiration_date)
                .is_none_or(|expiry| expiry > now)
    }
}

pub fn is_uneti_domain(domain: &str) -> bool {
    let domain = domain.trim_start_matches('.').trim().to_ascii_lowercase();
    domain == UNETI_DOMAIN || domain.ends_with(&format!(".{UNETI_DOMAIN}"))
}

fn jwt_expiry(token: &str) -> Option<f64> {
    let parts: Vec<&str> = token.split('.').collect();
    if parts.len() != JWT_PARTS {
        return None;
    }
    let payload = parts[1]
        .trim_end_matches('=')
        .replace('+', "-")
        .replace('/', "_");
    let payload = URL_SAFE_NO_PAD.decode(payload).ok()?;
    serde_json::from_slice::<Value>(&payload).ok()?["exp"].as_f64()
}

fn has_access_token(cookies: &[Cookie]) -> bool {
    cookies.iter().any(|cookie| cookie.name == ACCESS_TOKEN)
}

pub fn usable(cookies: Vec<Cookie>) -> Vec<Cookie> {
    let now = date::now_ms() as f64 / MS_PER_SECOND;
    let usable: Vec<Cookie> = cookies
        .into_iter()
        .filter(|cookie| cookie.is_usable(now))
        .collect();
    if has_access_token(&usable) {
        usable
    } else {
        Vec::new()
    }
}

pub struct CookieStore {
    path: PathBuf,
    lock: Mutex<()>,
}

impl CookieStore {
    pub fn new(path: PathBuf) -> Self {
        Self {
            path,
            lock: Mutex::new(()),
        }
    }

    pub fn save(&self, cookies: Vec<Cookie>) -> Result<()> {
        let cookies = usable(cookies);
        if cookies.is_empty() {
            return Err(Error::new("Failed to persist cookies securely"));
        }
        let sealed = secret::encrypt(&serde_json::to_string(&cookies)?)?;
        let _lock = self.lock.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(parent) = self.path.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(&self.path, sealed)?;
        logger::info(format!("[cookies] saved {} cookies", cookies.len()));
        Ok(())
    }

    fn load(&self) -> Result<Vec<Cookie>> {
        let sealed = {
            let _lock = self.lock.lock().unwrap_or_else(PoisonError::into_inner);
            match fs::read_to_string(&self.path) {
                Ok(sealed) => sealed,
                Err(error) if error.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
                Err(error) => return Err(error.into()),
            }
        };
        Ok(usable(serde_json::from_str(&secret::decrypt(&sealed)?)?))
    }

    fn load_or_warn(&self) -> Vec<Cookie> {
        self.load().unwrap_or_else(|error| {
            logger::warn(format!("[cookies] could not be read: {error}"));
            Vec::new()
        })
    }

    pub fn has_valid(&self) -> bool {
        !self.load_or_warn().is_empty()
    }

    pub fn header(&self) -> Option<String> {
        let cookies = self.load_or_warn();
        let header = cookies
            .iter()
            .map(|cookie| format!("{}={}", cookie.name, cookie.value))
            .collect::<Vec<_>>()
            .join("; ");
        (!header.is_empty()).then_some(header)
    }

    pub fn clear(&self) -> Result<()> {
        let _lock = self.lock.lock().unwrap_or_else(PoisonError::into_inner);
        json_file::remove(&self.path)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::{TempDir, jwt};

    fn cookie(name: &str, value: &str, domain: &str) -> Cookie {
        Cookie {
            name: name.into(),
            value: value.into(),
            domain: Some(domain.into()),
            expiration_date: None,
        }
    }

    #[test]
    fn keeps_only_uneti_cookies_with_a_live_token() {
        let dir = TempDir::new();
        let store = CookieStore::new(dir.path().join("cookies.dat"));
        assert!(!store.has_valid());
        let token = jwt(date::now_ms() / 1000 + 600);
        store
            .save(vec![
                cookie(ACCESS_TOKEN, &token, ".support.uneti.edu.vn"),
                cookie("theme", "dark", "uneti.edu.vn"),
                cookie("tracker", "1", "evil-uneti.edu.vn"),
            ])
            .unwrap();
        assert_eq!(
            store.header().unwrap(),
            format!("access_token={token}; theme=dark")
        );
        let on_disk = fs::read_to_string(dir.path().join("cookies.dat")).unwrap();
        assert!(!on_disk.contains("access_token"));
        store.clear().unwrap();
        assert!(!store.has_valid());
    }

    #[test]
    fn rejects_expired_or_opaque_tokens() {
        let expired = jwt(date::now_ms() / 1000 - 1);
        assert!(usable(vec![cookie(ACCESS_TOKEN, &expired, UNETI_DOMAIN)]).is_empty());
        assert!(usable(vec![cookie(ACCESS_TOKEN, "opaque", UNETI_DOMAIN)]).is_empty());
        assert!(usable(vec![cookie("theme", "dark", UNETI_DOMAIN)]).is_empty());
    }
}
