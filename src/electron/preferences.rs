use std::{fs, panic, path::Path};

use rusty_leveldb::{DB, Options};
use serde_json::{Map, Value};

use super::profile::Profile;
use crate::{
    core::{
        error::{Error, Result},
        logger,
    },
    storage::settings::{AI_SHARE_CONSENT, LANGUAGE, THEME},
};

const DATABASE: &str = "Local Storage/leveldb";
const COPY_DIR: &str = "electron-preferences";
const LOCK_FILE: &str = "LOCK";
const KEY_PREFIX: &[u8] = b"_file://\0\x01";
const LATIN1: u8 = 1;
const KEYS: [(&str, &str); 3] = [
    ("app-language", LANGUAGE),
    ("app-theme", THEME),
    ("uneti_ai_share_consent", AI_SHARE_CONSENT),
];

pub fn read(profile: &Profile, work_dir: &Path) -> Map<String, Value> {
    let result = panic::catch_unwind(|| read_copy(profile, work_dir))
        .unwrap_or_else(|_| Err(Error::new("The old preferences are damaged")));
    result.unwrap_or_else(|error| {
        logger::warn(format!("[import] preferences were not copied: {error}"));
        Map::from_iter([(AI_SHARE_CONSENT.to_owned(), false.into())])
    })
}

fn read_copy(profile: &Profile, work_dir: &Path) -> Result<Map<String, Value>> {
    let source = profile.path(DATABASE);
    if !source.is_dir() {
        return Ok(Map::new());
    }
    let copy = work_dir.join(COPY_DIR);
    fs::create_dir_all(&copy)?;
    let result = copy_database(&source, &copy).and_then(|()| read_database(&copy));
    let _ = fs::remove_dir_all(&copy);
    result
}

fn copy_database(source: &Path, copy: &Path) -> Result<()> {
    for file in fs::read_dir(source)? {
        let file = file?;
        if file.file_name() != LOCK_FILE {
            fs::copy(file.path(), copy.join(file.file_name()))?;
        }
    }
    Ok(())
}

fn read_database(dir: &Path) -> Result<Map<String, Value>> {
    let options = Options {
        create_if_missing: false,
        ..Options::default()
    };
    let mut database = DB::open(dir, options).map_err(|error| Error::new(error.to_string()))?;
    let found = KEYS.into_iter().filter_map(|(key, setting)| {
        let saved = decode(&database.get(&[KEY_PREFIX, key.as_bytes()].concat())?)?;
        let value = saved.parse().map_or_else(|_| saved.into(), Value::Bool);
        Some((setting.to_owned(), value))
    });
    Ok(found.collect())
}

fn decode(saved: &[u8]) -> Option<String> {
    match saved.split_first()? {
        (&LATIN1, text) => Some(text.iter().copied().map(char::from).collect()),
        (_, text) => {
            let units: Vec<u16> = text
                .as_chunks()
                .0
                .iter()
                .copied()
                .map(u16::from_le_bytes)
                .collect();
            String::from_utf16(&units).ok()
        }
    }
}
