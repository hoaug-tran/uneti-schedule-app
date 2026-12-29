mod files;
mod redact;

use std::{path::PathBuf, sync::OnceLock};

use serde_json::Value;

use self::files::LogFiles;
use super::date;
pub use redact::redact_text;

static FILES: OnceLock<LogFiles> = OnceLock::new();

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Level {
    Debug,
    Info,
    Warn,
    Error,
}

impl Level {
    pub fn parse(name: &str) -> Option<Self> {
        match name {
            "debug" => Some(Self::Debug),
            "info" => Some(Self::Info),
            "warn" => Some(Self::Warn),
            "error" => Some(Self::Error),
            _ => None,
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::Debug => "DEBUG",
            Self::Info => "INFO",
            Self::Warn => "WARN",
            Self::Error => "ERROR",
        }
    }

    fn is_enabled(self) -> bool {
        cfg!(debug_assertions) || self >= Self::Info
    }
}

pub fn init(dir: PathBuf) {
    let _ = FILES.set(LogFiles::open(dir));
}

pub fn current_file() -> Option<PathBuf> {
    FILES.get().map(LogFiles::current_path)
}

pub fn debug(message: impl AsRef<str>) {
    log(Level::Debug, message.as_ref(), &Value::Null);
}

pub fn info(message: impl AsRef<str>) {
    log(Level::Info, message.as_ref(), &Value::Null);
}

pub fn warn(message: impl AsRef<str>) {
    log(Level::Warn, message.as_ref(), &Value::Null);
}

pub fn error(message: impl AsRef<str>) {
    log(Level::Error, message.as_ref(), &Value::Null);
}

pub fn log(level: Level, message: &str, context: &Value) {
    if !level.is_enabled() {
        return;
    }
    let line = format_line(date::now_ms(), level, message, context);
    if cfg!(debug_assertions) {
        println!("{line}");
    }
    if let Some(files) = FILES.get() {
        files.append(&line);
    }
}

fn format_line(now: i64, level: Level, message: &str, context: &Value) -> String {
    let time = date::vietnam_at(now).format("%Y-%m-%d %H:%M:%S%.3f");
    let message = redact_text(message);
    let context = redact::describe_context(context);
    format!("[{time}] [{}] {message}{context}", level.label())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::golden;

    #[test]
    fn matches_the_previous_log_format() {
        golden::check("logger", |name, args| match name {
            "sanitizeLogText" => Ok(redact_text(args[0].as_str().unwrap_or_default()).into()),
            "formatMessage" => {
                Ok(format_line(golden::NOW, Level::Info, "hello", &args[0]).into())
            }
            _ => unreachable!("unknown case {name}"),
        });
    }
}
