use std::path::PathBuf;

use tauri::{AppHandle, Manager};

use crate::core::debug_env;

const SETTINGS_FILE: &str = "config.json";
const STORE_DIR: &str = "store";
const CHATS_FILE: &str = "ai-chats.json";
const LOGS_DIR: &str = "logs";

pub struct Paths {
    pub settings: PathBuf,
    pub store: PathBuf,
    pub chats: PathBuf,
    pub logs: PathBuf,
}

impl Paths {
    pub fn resolve(app: &AppHandle) -> tauri::Result<Self> {
        let data = match debug_env::var("UNETI_TEST_USER_DATA") {
            Some(dir) => PathBuf::from(dir),
            None => app.path().app_data_dir()?,
        };
        Ok(Self {
            settings: data.join(SETTINGS_FILE),
            store: data.join(STORE_DIR),
            chats: data.join(STORE_DIR).join(CHATS_FILE),
            logs: data.join(LOGS_DIR),
        })
    }
}
