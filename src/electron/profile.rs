use std::{
    env, fs,
    io::ErrorKind,
    path::{Path, PathBuf},
};

use serde_json::Value;

use super::vault;
use crate::{
    core::{debug_env, error::Result},
    storage::json_file::{self, Backup},
};

const PROFILE_DIR: &str = "uneti-schedule-widget";
const UPDATE_CACHE_DIR: &str = "uneti-schedule-widget-updater";
const COOKIES_TARGET: &str = "uneti-schedule-app/cookies";

pub struct Profile {
    dir: PathBuf,
    cookies_target: Option<String>,
}

impl Profile {
    pub fn installed() -> Option<Self> {
        if cfg!(debug_assertions) {
            return debug_env::var("UNETI_ELECTRON_PROFILE").map(|dir| Self::new(dir.into(), None));
        }
        let dir = Path::new(&env::var_os("APPDATA")?).join(PROFILE_DIR);
        Some(Self::new(dir, Some(COOKIES_TARGET.to_owned())))
    }

    pub(super) fn new(dir: PathBuf, cookies_target: Option<String>) -> Self {
        Self {
            dir,
            cookies_target,
        }
    }

    pub fn exists(&self) -> bool {
        self.dir.is_dir()
    }

    pub(super) fn path(&self, name: &str) -> PathBuf {
        self.dir.join(name)
    }

    pub(super) fn store_file(&self, name: &str) -> PathBuf {
        self.dir.join("store").join(name)
    }

    pub(super) fn cookies_target(&self) -> Option<&str> {
        self.cookies_target.as_deref()
    }

    pub(super) fn config(&self) -> Result<Value> {
        Ok(json_file::read(&self.path("config.json"), Backup::None)?.unwrap_or_default())
    }

    pub fn erase(&self) -> Result<()> {
        if let Some(target) = self.cookies_target() {
            vault::forget_credential(target)?;
        }
        remove_dir(&self.dir)
    }
}

pub fn remove_update_cache() -> Result<()> {
    match env::var_os("LOCALAPPDATA").filter(|_| !cfg!(debug_assertions)) {
        Some(dir) => remove_dir(&Path::new(&dir).join(UPDATE_CACHE_DIR)),
        None => Ok(()),
    }
}

fn remove_dir(dir: &Path) -> Result<()> {
    match fs::remove_dir_all(dir) {
        Err(error) if error.kind() != ErrorKind::NotFound => Err(error.into()),
        _ => Ok(()),
    }
}
