use serde_json::Value;

#[derive(Debug, Clone, PartialEq)]
pub struct ToolRequest {
    pub id: String,
    pub name: String,
    pub args: Value,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Message {
    System(String),
    User(String),
    Assistant {
        content: String,
        requests: Vec<ToolRequest>,
    },
    Tool {
        id: String,
        name: String,
        content: String,
    },
}

impl Message {
    pub fn assistant(content: String) -> Self {
        Self::Assistant {
            content,
            requests: Vec::new(),
        }
    }

    pub fn content(&self) -> &str {
        match self {
            Self::System(content)
            | Self::User(content)
            | Self::Assistant { content, .. }
            | Self::Tool { content, .. } => content,
        }
    }
}

#[derive(Debug, Clone, Default)]
pub struct Turn {
    pub content: String,
    pub requests: Vec<ToolRequest>,
}

#[derive(Clone, Copy)]
pub enum Format<'a> {
    Text,
    Stream,
    Json,
    Schema(&'a Value),
    Tools(&'a Value),
}

impl Format<'_> {
    pub fn is_json(self) -> bool {
        matches!(self, Self::Json | Self::Schema(_))
    }

    pub fn is_stream(self) -> bool {
        matches!(self, Self::Stream)
    }
}

pub struct Request<'a> {
    pub messages: &'a [Message],
    pub format: Format<'a>,
    pub max_tokens: u32,
    pub temperature: Option<f64>,
}
