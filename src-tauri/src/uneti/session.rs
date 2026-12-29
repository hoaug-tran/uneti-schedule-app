use std::sync::{Mutex, MutexGuard, PoisonError};

use tokio_util::sync::CancellationToken;

use crate::core::error::{Error, Result};

#[derive(Clone)]
pub struct Snapshot {
    generation: u64,
    cancelled: CancellationToken,
}

impl Snapshot {
    pub fn is_cancelled(&self) -> bool {
        self.cancelled.is_cancelled()
    }

    pub async fn cancelled(&self) {
        self.cancelled.cancelled().await;
    }

    pub fn ensure_active(&self) -> Result<()> {
        if self.is_cancelled() {
            Err(Error::SessionChanged)
        } else {
            Ok(())
        }
    }

    pub fn generation(&self) -> u64 {
        self.generation
    }
}

pub struct Session {
    current: Mutex<Snapshot>,
}

impl Default for Session {
    fn default() -> Self {
        Self {
            current: Mutex::new(Snapshot {
                generation: 0,
                cancelled: CancellationToken::new(),
            }),
        }
    }
}

impl Session {
    fn current(&self) -> MutexGuard<'_, Snapshot> {
        self.current.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn capture(&self) -> Snapshot {
        self.current().clone()
    }

    pub fn invalidate(&self) -> Snapshot {
        let mut current = self.current();
        current.cancelled.cancel();
        *current = Snapshot {
            generation: current.generation + 1,
            cancelled: CancellationToken::new(),
        };
        current.clone()
    }
}
