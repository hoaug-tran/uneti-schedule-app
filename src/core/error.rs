use std::fmt;

use serde::{Serialize, Serializer};

#[derive(Debug, Clone, PartialEq)]
pub enum Error {
    AuthExpired(String),
    BrowserMissing,
    Cancelled,
    SessionChanged,
    Message(String),
}

pub type Result<T, E = Error> = std::result::Result<T, E>;

impl Error {
    pub fn new(message: impl Into<String>) -> Self {
        Self::Message(message.into())
    }

    pub fn is_auth(&self) -> bool {
        matches!(self, Self::AuthExpired(_))
    }
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::AuthExpired(message) | Self::Message(message) => f.write_str(message),
            Self::BrowserMissing => f.write_str("WebView2 is not installed"),
            Self::Cancelled => f.write_str("Cancelled"),
            Self::SessionChanged => f.write_str("Session changed"),
        }
    }
}

impl std::error::Error for Error {}

impl Serialize for Error {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(self)
    }
}

macro_rules! from_error {
    ($($source:ty),+ $(,)?) => {
        $(impl From<$source> for Error {
            fn from(error: $source) -> Self {
                Self::Message(error.to_string())
            }
        })+
    };
}

from_error!(
    std::io::Error,
    serde_json::Error,
    tokio::task::JoinError,
    windows::core::Error,
);
