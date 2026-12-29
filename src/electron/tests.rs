use std::fs;

use aes_gcm::{Aes256Gcm, KeyInit, Nonce, aead::Aead};
use base64::{Engine, engine::general_purpose::STANDARD};
use rusty_leveldb::{DB, Options};
use windows::{
    Win32::Security::Credentials::{
        CRED_PERSIST_SESSION, CRED_TYPE_GENERIC, CREDENTIALW, CredWriteW,
    },
    core::{HSTRING, PWSTR},
};

use super::*;
use crate::{
    core::date,
    storage::settings::{AI_SHARE_CONSENT, LANGUAGE, THEME},
    testing::{TempDir, jwt},
};

const KEY: [u8; 32] = [7; 32];
const NONCE: [u8; 12] = [9; 12];
const HOUR_S: i64 = 3600;
const OWNER: &str = "0123456789abcdef0123456789abcdef";

fn seal(plain: &str) -> String {
    let cipher = Aes256Gcm::new_from_slice(&KEY).unwrap();
    let text = cipher
        .encrypt(&Nonce::from(NONCE), plain.as_bytes())
        .unwrap();
    let sealed = [b"v10".as_slice(), &NONCE, &text].concat();
    format!("v1:{}", STANDARD.encode(sealed))
}

fn write_cookies(target: &str) {
    let expiry = date::now_ms() / 1000 + HOUR_S;
    let mut saved = json!([{
        "name": "access_token",
        "value": jwt(expiry),
        "domain": ".uneti.edu.vn",
        "path": "/",
    }])
    .to_string()
    .into_bytes();
    let mut target = HSTRING::from(target).to_vec();
    target.push(0);
    let credential = CREDENTIALW {
        Type: CRED_TYPE_GENERIC,
        TargetName: PWSTR(target.as_mut_ptr()),
        CredentialBlobSize: saved.len() as u32,
        CredentialBlob: saved.as_mut_ptr(),
        Persist: CRED_PERSIST_SESSION,
        ..Default::default()
    };
    unsafe { CredWriteW(&credential, 0) }.unwrap();
}

fn write_preferences(dir: &Path) {
    let dir = dir.join("Local Storage/leveldb");
    fs::create_dir_all(&dir).unwrap();
    let mut database = DB::open(&dir, Options::default()).unwrap();
    for (key, value) in [
        ("app-theme", b"\x01light".as_slice()),
        ("app-language", b"\x00e\0n\0"),
        ("uneti_ai_share_consent", b"\x01false"),
    ] {
        let key = [b"_file://\0\x01".as_slice(), key.as_bytes()].concat();
        database.put(&key, value).unwrap();
    }
    database.close().unwrap();
}

struct Setup {
    electron: TempDir,
    rust: TempDir,
    target: String,
}

impl Setup {
    fn new() -> Self {
        let electron = TempDir::new();
        let target = format!("{}/cookies", electron.path().display());
        Self {
            electron,
            rust: TempDir::new(),
            target,
        }
    }

    fn with_electron_data() -> Self {
        let setup = Self::new();
        let dir = setup.electron.path();
        let write = |name: &str, value: Value| {
            json_file::write(&dir.join(name), &value, Backup::None, || Ok(())).unwrap();
        };
        let key = [b"DPAPI".as_slice(), &secret::protect(&KEY).unwrap()].concat();
        write(
            "Local State",
            json!({ "os_crypt": { "encrypted_key": STANDARD.encode(key) } }),
        );
        let threads = json!([{ "id": "chat_1", "title": "Hỏi", "messages": [] }]);
        write(
            "config.json",
            json!({
                "autoUpdate": false,
                "openAtLogin": true,
                "lastAppVersion": "1.9.6",
                "aiConnectionV2": { "mode": "custom", "custom": { "endpoint": "https://a.com/v1" } },
                "aiCredential": { "endpoint": "https://a.com/v1", "encrypted": seal("api-key") },
                "aiChatsV1": {
                    OWNER: format!("enc:{}", seal(&threads.to_string())),
                    "damaged": "enc:v1:AAAA",
                },
            }),
        );
        write("store/user.json", json!({ "MaSinhVien": "123" }));
        write(
            "store/schedules.json",
            json!({ "2026-12-28": { "data": [] } }),
        );
        write("store/academic-results.json", json!({ "subjects": [] }));
        write_preferences(dir);
        write_cookies(&setup.target);
        setup
    }

    fn profile(&self) -> Profile {
        Profile::new(self.electron.path().into(), Some(self.target.clone()))
    }

    fn import(&self) -> (Settings, Uneti) {
        let store = self.rust.path().join("store");
        let settings = Settings::open(self.rust.path().join("config.json"));
        let uneti = Uneti::open(&store);
        import(
            &self.profile(),
            &Destination {
                settings: &settings,
                uneti: &uneti,
                store: &store,
                chats: &store.join("ai-chats.json"),
            },
        )
        .unwrap();
        (settings, uneti)
    }

    fn chats(&self) -> Value {
        let path = self.rust.path().join("store/ai-chats.json");
        json_file::read(&path, Backup::None).unwrap().unwrap()
    }
}

impl Drop for Setup {
    fn drop(&mut self) {
        let _ = vault::forget_credential(&self.target);
    }
}

#[test]
fn copies_everything_from_the_electron_app() {
    let setup = Setup::with_electron_data();
    let before = fs::read(setup.electron.path().join("config.json")).unwrap();
    let (settings, uneti) = setup.import();

    assert!(uneti.cookies.has_valid());
    assert_eq!(uneti.account.student_id().unwrap().as_deref(), Some("123"));
    assert_eq!(settings.get(AUTO_UPDATE), false);
    assert_eq!(settings.get(OPEN_AT_LOGIN), true);
    assert_eq!(settings.get("aiConnectionV2")["mode"], "custom");
    assert!(settings.get("lastAppVersion").is_null());
    let key = settings.get(CREDENTIAL)["encrypted"].clone();
    assert_eq!(secret::decrypt(key.as_str().unwrap()).unwrap(), "api-key");
    assert_eq!(settings.get(THEME), "light");
    assert_eq!(settings.get(LANGUAGE), "en");
    assert_eq!(settings.get(AI_SHARE_CONSENT), false);
    let copied = setup.rust.path().join("store/electron-preferences");
    assert!(!copied.exists());
    let chats = setup.chats();
    assert_eq!(chats.as_object().unwrap().len(), 1);
    let threads = secret::decrypt(chats[OWNER].as_str().unwrap()).unwrap();
    assert!(threads.contains("chat_1"));

    let after = fs::read(setup.electron.path().join("config.json")).unwrap();
    assert_eq!(before, after);
}

#[test]
fn imports_only_once() {
    let setup = Setup::with_electron_data();
    let (settings, uneti) = setup.import();
    settings.set(AUTO_UPDATE, true).unwrap();
    uneti.account.clear().unwrap();
    let (settings, uneti) = setup.import();
    assert_eq!(settings.get(AUTO_UPDATE), true);
    assert_eq!(uneti.account.student_id().unwrap(), None);
}

#[test]
fn keeps_what_the_new_app_already_has() {
    let setup = Setup::with_electron_data();
    let store = setup.rust.path().join("store");
    let account = json!({ "MaSinhVien": "456" });
    json_file::write(&store.join("user.json"), &account, Backup::None, || Ok(())).unwrap();
    let (_, uneti) = setup.import();
    assert_eq!(uneti.account.student_id().unwrap().as_deref(), Some("456"));
    assert!(!uneti.cookies.has_valid());
    assert!(!store.join("schedules.json").exists());
}

#[test]
fn stops_sharing_when_the_old_choice_is_unreadable() {
    let setup = Setup::with_electron_data();
    let database = setup.electron.path().join("Local Storage/leveldb");
    fs::write(database.join("CURRENT"), "MANIFEST-999999\n").unwrap();
    let (settings, _) = setup.import();
    assert_eq!(settings.get(AI_SHARE_CONSENT), false);
    assert!(settings.get(THEME).is_null());
}

#[test]
fn erases_the_electron_profile() {
    let setup = Setup::with_electron_data();
    setup.profile().erase().unwrap();
    assert!(!setup.electron.path().exists());
    assert!(!setup.profile().exists());
    setup.profile().erase().unwrap();
}
