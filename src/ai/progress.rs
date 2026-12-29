use serde::Serialize;
use serde_json::Value;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Phase {
    Understanding,
    Connecting,
    Queued,
    Processing,
    Generating,
    Retrieving,
    Simulating,
    CheckingSchedule,
    Context,
    Synthesizing,
}

pub enum Update {
    Phase(Phase),
    Text(String),
    Evidence(Value),
}

pub type Listener<'a> = &'a (dyn Fn(Update) + Send + Sync);
