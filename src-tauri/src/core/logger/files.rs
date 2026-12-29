use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    sync::{Mutex, PoisonError},
    time::{Duration, SystemTime},
};

use chrono::Utc;

const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES: u64 = 10 * 1024 * 1024;
const MAX_AGE: Duration = Duration::from_secs(7 * 24 * 60 * 60);
const MAX_ROTATIONS: u32 = 100;

pub struct LogFiles {
    dir: PathBuf,
    write_lock: Mutex<()>,
}

struct LogFile {
    path: PathBuf,
    modified: SystemTime,
    bytes: u64,
}

impl LogFiles {
    pub fn open(dir: PathBuf) -> Self {
        let _ = fs::create_dir_all(&dir);
        let files = Self {
            dir,
            write_lock: Mutex::new(()),
        };
        files.clean();
        files
    }

    pub fn current_path(&self) -> PathBuf {
        self.dir.join(format!("app-{}.log", today()))
    }

    pub fn append(&self, line: &str) {
        let _guard = self
            .write_lock
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        if let Err(error) = self.write(line) {
            eprintln!("[logger] write failed: {error}");
        }
    }

    fn write(&self, line: &str) -> io::Result<()> {
        let path = self.current_path();
        match fs::metadata(&path) {
            Ok(file) if file.len() >= MAX_FILE_BYTES => self.rotate(&path)?,
            Ok(_) => {}
            Err(_) => self.clean(),
        }
        let mut file = fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(path)?;
        writeln!(file, "{line}")
    }

    fn rotate(&self, path: &Path) -> io::Result<()> {
        let archive = (1..MAX_ROTATIONS)
            .map(|index| self.dir.join(format!("app-{}.{index}.log", today())))
            .find(|candidate| !candidate.exists());
        if let Some(archive) = archive {
            fs::rename(path, archive)?;
            self.clean();
        }
        Ok(())
    }

    fn list(&self) -> Vec<LogFile> {
        let Ok(entries) = fs::read_dir(&self.dir) else {
            return Vec::new();
        };
        entries
            .flatten()
            .filter(|entry| {
                let name = entry.file_name();
                let name = name.to_string_lossy();
                name.starts_with("app-") && name.ends_with(".log")
            })
            .filter_map(|entry| {
                let file = entry.metadata().ok()?;
                Some(LogFile {
                    path: entry.path(),
                    modified: file.modified().ok()?,
                    bytes: file.len(),
                })
            })
            .collect()
    }

    fn clean(&self) {
        let mut files = self.list();
        files.sort_by_key(|file| file.modified);
        let mut total: u64 = files.iter().map(|file| file.bytes).sum();
        let current = self.current_path();
        for file in files {
            let is_old = file.modified.elapsed().is_ok_and(|age| age > MAX_AGE);
            let is_over_budget = total > MAX_TOTAL_BYTES && file.path != current;
            if (is_old || is_over_budget) && fs::remove_file(&file.path).is_ok() {
                total -= file.bytes;
            }
        }
    }
}

fn today() -> String {
    Utc::now().format("%Y-%m-%d").to_string()
}
