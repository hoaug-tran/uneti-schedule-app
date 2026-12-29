use std::{
    fs,
    io::{self, ErrorKind},
    path::{Path, PathBuf},
    sync::{
        Mutex, PoisonError,
        atomic::{AtomicU64, Ordering},
    },
    thread,
    time::Duration,
};

use serde_json::Value;

use crate::core::{
    error::{Error, Result},
    logger,
};

const RENAME_ATTEMPTS: u32 = 4;
const RENAME_RETRY_DELAY: Duration = Duration::from_millis(60);
const ERROR_SHARING_VIOLATION: i32 = 32;

static WRITE_LOCK: Mutex<()> = Mutex::new(());
static TEMP_SEQUENCE: AtomicU64 = AtomicU64::new(0);

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Backup {
    Keep,
    None,
}

pub fn read(path: &Path, backup: Backup) -> Result<Option<Value>> {
    match read_file(path)? {
        Some(Ok(value)) => return Ok(Some(value)),
        Some(Err(_)) if backup == Backup::Keep => logger::warn(format!(
            "[storage] {} is not valid JSON, trying its backup",
            file_name(path)
        )),
        _ => {}
    }
    if backup == Backup::None {
        return Ok(None);
    }
    Ok(read_file(&backup_path(path))?.and_then(Result::ok))
}

fn read_file(path: &Path) -> Result<Option<Result<Value>>> {
    match fs::read(path) {
        Ok(bytes) => Ok(Some(serde_json::from_slice(&bytes).map_err(Error::from))),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.into()),
    }
}

pub fn write(
    path: &Path,
    value: &Value,
    backup: Backup,
    guard: impl Fn() -> Result<()>,
) -> Result<()> {
    let _lock = WRITE_LOCK.lock().unwrap_or_else(PoisonError::into_inner);
    guard()?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let temp = temp_path(path);
    let result = replace_file(path, &temp, value, backup, guard);
    let _ = fs::remove_file(&temp);
    result
}

fn replace_file(
    path: &Path,
    temp: &Path,
    value: &Value,
    backup: Backup,
    guard: impl Fn() -> Result<()>,
) -> Result<()> {
    fs::write(temp, serde_json::to_vec_pretty(value)?)?;
    guard()?;
    match backup {
        Backup::Keep => ignore_missing(fs::copy(path, backup_path(path)).map(drop))?,
        Backup::None => remove(&backup_path(path))?,
    }
    for attempt in 1.. {
        guard()?;
        match fs::rename(temp, path) {
            Ok(()) => break,
            Err(error) if attempt < RENAME_ATTEMPTS && is_locked(&error) => {
                thread::sleep(RENAME_RETRY_DELAY);
            }
            Err(error) => return Err(error.into()),
        }
    }
    Ok(())
}

pub fn erase(path: &Path) -> Result<()> {
    let _lock = WRITE_LOCK.lock().unwrap_or_else(PoisonError::into_inner);
    remove(&backup_path(path))?;
    remove(path)
}

pub fn remove(path: &Path) -> Result<()> {
    ignore_missing(fs::remove_file(path))
}

fn ignore_missing(result: io::Result<()>) -> Result<()> {
    match result {
        Err(error) if error.kind() != ErrorKind::NotFound => Err(error.into()),
        _ => Ok(()),
    }
}

fn is_locked(error: &io::Error) -> bool {
    error.kind() == ErrorKind::PermissionDenied
        || error.raw_os_error() == Some(ERROR_SHARING_VIOLATION)
}

fn file_name(path: &Path) -> String {
    path.file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}

fn backup_path(path: &Path) -> PathBuf {
    path.with_file_name(format!("{}.bak", file_name(path)))
}

fn temp_path(path: &Path) -> PathBuf {
    let sequence = TEMP_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    let process = std::process::id();
    path.with_file_name(format!(".{}.{process}-{sequence}.tmp", file_name(path)))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::testing::TempDir;

    #[test]
    fn recovers_from_a_broken_file_and_cleans_up() {
        let dir = TempDir::new();
        let path = dir.path().join("store/data.json");
        write(&path, &json!({ "v": 1 }), Backup::Keep, || Ok(())).unwrap();
        write(&path, &json!({ "v": 2 }), Backup::Keep, || Ok(())).unwrap();
        fs::write(&path, "{broken").unwrap();
        assert_eq!(read(&path, Backup::Keep).unwrap(), Some(json!({ "v": 1 })));
        assert_eq!(read(&path, Backup::None).unwrap(), None);
        assert_eq!(fs::read_dir(path.parent().unwrap()).unwrap().count(), 2);
        erase(&path).unwrap();
        assert_eq!(fs::read_dir(path.parent().unwrap()).unwrap().count(), 0);
    }

    #[test]
    fn a_failed_guard_keeps_the_previous_file() {
        let dir = TempDir::new();
        let path = dir.path().join("data.json");
        write(&path, &json!(1), Backup::None, || Ok(())).unwrap();
        let refused = write(&path, &json!(2), Backup::None, || {
            Err(Error::SessionChanged)
        });
        assert_eq!(refused, Err(Error::SessionChanged));
        assert_eq!(read(&path, Backup::None).unwrap(), Some(json!(1)));
    }
}
