use std::{env, path::PathBuf};

use super::APP_ID;
use crate::core::{
    debug_env,
    error::{Error, Result},
};

const SETTINGS_FILE: &str = "config.json";
const STORE_DIR: &str = "store";
const CHATS_FILE: &str = "ai-chats.json";
const LOGS_DIR: &str = "logs";
const BROWSER_DIR: &str = "browser";

pub struct Paths {
    pub settings: PathBuf,
    pub store: PathBuf,
    pub chats: PathBuf,
    pub logs: PathBuf,
    pub browser: PathBuf,
}

impl Paths {
    pub fn resolve() -> Result<Self> {
        let test_dir = debug_env::var("UNETI_TEST_USER_DATA").map(PathBuf::from);
        let app_dir = |variable: &str| match &test_dir {
            Some(dir) => Ok(dir.clone()),
            None => env::var_os(variable)
                .map(|dir| PathBuf::from(dir).join(APP_ID))
                .ok_or_else(|| Error::new(format!("{variable} is not set"))),
        };
        let data = app_dir("APPDATA")?;
        Ok(Self {
            settings: data.join(SETTINGS_FILE),
            store: data.join(STORE_DIR),
            chats: data.join(STORE_DIR).join(CHATS_FILE),
            logs: data.join(LOGS_DIR),
            browser: app_dir("LOCALAPPDATA")?.join(BROWSER_DIR),
        })
    }
}
