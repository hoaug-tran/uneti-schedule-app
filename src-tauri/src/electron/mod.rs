mod preferences;
mod profile;
mod uninstall;
mod vault;

#[cfg(test)]
mod tests;

use std::path::Path;

use serde_json::{Map, Value, json};

use self::vault::Vault;
pub use self::{
    preferences::PENDING_PREFERENCES,
    profile::{Profile, remove_update_cache},
    uninstall::OldApp,
};
use crate::{
    core::{
        error::{Error, Result},
        logger,
    },
    storage::{
        json_file::{self, Backup},
        secret,
        settings::{AUTO_UPDATE, MINIMIZE_HINT_SHOWN, OPEN_AT_LOGIN, Settings},
    },
    uneti::{ACCOUNT_FILE, DATA_FILES, Uneti},
};

const IMPORTED: &str = "importedFromElectron";
const CHATS: &str = "aiChatsV1";
const SEALED_CHATS_PREFIX: &str = "enc:";
const CREDENTIAL: &str = "aiCredential";
const COPIED_SETTINGS: [&str; 4] = [
    AUTO_UPDATE,
    MINIMIZE_HINT_SHOWN,
    OPEN_AT_LOGIN,
    "aiConnectionV2",
];

pub struct Destination<'a> {
    pub settings: &'a Settings,
    pub uneti: &'a Uneti,
    pub store: &'a Path,
    pub chats: &'a Path,
}

pub fn import(profile: &Profile, destination: &Destination<'_>) -> Result<()> {
    let settings = destination.settings;
    if settings.flag(IMPORTED, false) || !profile.exists() {
        return Ok(());
    }
    logger::info("[import] copying data from the Electron app");
    let config = profile.config()?;
    let vault = Vault::open(profile);
    if destination.uneti.account.student_id()?.is_none() {
        import_account(profile, &vault, destination)?;
    }
    import_chats(&config[CHATS], &vault, destination.chats)?;
    let credential = import_credential(&config[CREDENTIAL], &vault);
    let preferences = preferences::read(profile, destination.store);
    settings.update(|values| {
        for key in COPIED_SETTINGS {
            add_missing(values, key, &config[key]);
        }
        add_missing(values, CREDENTIAL, &credential);
        values.insert(PENDING_PREFERENCES.into(), preferences);
        values.insert(IMPORTED.into(), true.into());
    })?;
    logger::info("[import] finished");
    Ok(())
}

fn add_missing(values: &mut Map<String, Value>, key: &str, value: &Value) {
    if !value.is_null() && !values.contains_key(key) {
        values.insert(key.to_owned(), value.clone());
    }
}

fn import_account(profile: &Profile, vault: &Vault, destination: &Destination<'_>) -> Result<()> {
    let copy = |name: &str| -> Result<()> {
        match json_file::read(&profile.store_file(name), Backup::Keep)? {
            Some(data) => json_file::write(
                &destination.store.join(name),
                &data,
                Backup::None,
                || Ok(()),
            ),
            None => Ok(()),
        }
    };
    DATA_FILES.into_iter().try_for_each(copy)?;
    let cookies = vault
        .cookies(profile)
        .and_then(|cookies| destination.uneti.cookies.save(cookies));
    if let Err(error) = cookies {
        logger::warn(format!("[import] the login was not copied: {error}"));
    }
    copy(ACCOUNT_FILE)
}

fn import_chats(chats: &Value, vault: &Vault, path: &Path) -> Result<()> {
    let Some(owners) = chats.as_object().filter(|_| !path.exists()) else {
        return Ok(());
    };
    let mut imported = Map::new();
    for (owner, threads) in owners {
        match reseal_chats(threads, vault) {
            Ok(sealed) => {
                imported.insert(owner.clone(), sealed.into());
            }
            Err(error) => logger::warn(format!("[import] chats were not copied: {error}")),
        }
    }
    if imported.is_empty() {
        return Ok(());
    }
    json_file::write(path, &imported.into(), Backup::None, || Ok(()))
}

fn reseal_chats(threads: &Value, vault: &Vault) -> Result<String> {
    let plain = match threads {
        Value::Array(_) => threads.to_string(),
        Value::String(sealed) => {
            let sealed = sealed
                .strip_prefix(SEALED_CHATS_PREFIX)
                .ok_or_else(|| Error::new("Unknown chat format"))?;
            vault.decrypt(sealed)?
        }
        _ => return Err(Error::new("Unknown chat format")),
    };
    secret::encrypt(&plain)
}

fn import_credential(credential: &Value, vault: &Vault) -> Value {
    let Some(sealed) = credential["encrypted"].as_str() else {
        return Value::Null;
    };
    match vault.decrypt(sealed).and_then(|key| secret::encrypt(&key)) {
        Ok(encrypted) => json!({ "endpoint": credential["endpoint"], "encrypted": encrypted }),
        Err(error) => {
            logger::warn(format!("[import] the API key was not copied: {error}"));
            Value::Null
        }
    }
}
