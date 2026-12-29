use std::mem;

use serde_json::Value;

use super::connection::Provider;
use crate::{
    ai::{
        limits::ANSWER_CHARS,
        progress::{Listener, Phase, Update},
    },
    core::{
        error::{Error, Result},
        i18n::t,
        js::{self, utf16_len},
    },
};

const MAX_LINE_BYTES: usize = 128 * 1024;
const THINK_START: &str = "<think>";
const THINK_END: &str = "</think>";
const END_OF_STREAM: &str = "[DONE]";

#[derive(Default)]
struct ThinkingFilter {
    pending: String,
    is_thinking: bool,
}

impl ThinkingFilter {
    fn push(&mut self, text: &str) -> String {
        self.pending.push_str(text);
        let mut visible = String::new();
        loop {
            let tag = if self.is_thinking {
                THINK_END
            } else {
                THINK_START
            };
            let found = self.pending.to_ascii_lowercase().find(tag);
            let end = found.unwrap_or_else(|| start_of_partial_tag(&self.pending, tag));
            if !self.is_thinking {
                visible.push_str(&self.pending[..end]);
            }
            if found.is_none() {
                self.pending.drain(..end);
                return visible;
            }
            self.pending.drain(..end + tag.len());
            self.is_thinking = !self.is_thinking;
        }
    }

    fn finish(&mut self) -> String {
        if self.is_thinking {
            String::new()
        } else {
            mem::take(&mut self.pending)
        }
    }
}

fn start_of_partial_tag(text: &str, tag: &str) -> usize {
    text.rfind('<')
        .filter(|start| text.len() - start < tag.len())
        .unwrap_or(text.len())
}

pub struct StreamReader<'a> {
    provider: Provider,
    listener: Listener<'a>,
    buffer: Vec<u8>,
    event: String,
    data: Vec<String>,
    filter: ThinkingFilter,
    content: String,
    is_done: bool,
}

impl<'a> StreamReader<'a> {
    pub fn new(provider: Provider, listener: Listener<'a>) -> Self {
        Self {
            provider,
            listener,
            buffer: Vec::new(),
            event: String::new(),
            data: Vec::new(),
            filter: ThinkingFilter::default(),
            content: String::new(),
            is_done: false,
        }
    }

    pub fn push(&mut self, chunk: &[u8]) -> Result<()> {
        self.buffer.extend_from_slice(chunk);
        while let Some(end) = self.buffer.iter().position(|byte| *byte == b'\n') {
            let line: Vec<u8> = self.buffer.drain(..=end).collect();
            self.read_line(&line)?;
        }
        if self.buffer.len() > MAX_LINE_BYTES {
            return Err(Error::new(t("aiStreamLimit")));
        }
        Ok(())
    }

    pub fn finish(mut self) -> Result<String> {
        let rest = mem::take(&mut self.buffer);
        self.read_line(&rest)?;
        self.dispatch()?;
        let rest = self.filter.finish();
        self.show(&rest)?;
        if self.is_done {
            Ok(self.content)
        } else {
            Err(Error::new(t("aiDisconnected")))
        }
    }

    fn read_line(&mut self, line: &[u8]) -> Result<()> {
        let line = String::from_utf8_lossy(line);
        let line = line.trim_end_matches(['\n', '\r']);
        match self.provider {
            Provider::Ollama if line.trim().is_empty() => Ok(()),
            Provider::Ollama => self.accept(line),
            Provider::OpenAi => self.read_event_line(line),
        }
    }

    fn read_event_line(&mut self, line: &str) -> Result<()> {
        if line.is_empty() {
            return self.dispatch();
        }
        if let Some(event) = line.strip_prefix("event:") {
            self.event = event.trim().to_owned();
        } else if let Some(data) = line.strip_prefix("data:") {
            self.data.push(data.trim_start().to_owned());
        }
        Ok(())
    }

    fn dispatch(&mut self) -> Result<()> {
        let event = mem::take(&mut self.event);
        let data = mem::take(&mut self.data).join("\n");
        match event.as_str() {
            _ if data.is_empty() => Ok(()),
            _ if data == END_OF_STREAM => {
                self.is_done = true;
                Ok(())
            }
            "" | "message" | "status" => self.accept(&data),
            "error" => Err(Error::new(t("aiIncomplete"))),
            _ => Ok(()),
        }
    }

    fn accept(&mut self, payload: &str) -> Result<()> {
        let payload: Value =
            serde_json::from_str(payload).map_err(|_| Error::new(t("aiInvalidStream")))?;
        if js::truthy(&payload["error"]) {
            return Err(Error::new(t("aiIncomplete")));
        }
        match payload["phase"].as_str() {
            Some("queued") => (self.listener)(Update::Phase(Phase::Queued)),
            Some("processing") => (self.listener)(Update::Phase(Phase::Processing)),
            _ => {}
        }
        let (text, is_last) = match self.provider {
            Provider::Ollama => (&payload["message"]["content"], payload["done"] == true),
            Provider::OpenAi => {
                let choice = &payload["choices"][0];
                (
                    &choice["delta"]["content"],
                    !choice["finish_reason"].is_null(),
                )
            }
        };
        let visible = self.filter.push(text.as_str().unwrap_or_default());
        self.show(&visible)?;
        self.is_done |= is_last;
        Ok(())
    }

    fn show(&mut self, text: &str) -> Result<()> {
        if text.is_empty() {
            return Ok(());
        }
        if self.content.is_empty() {
            (self.listener)(Update::Phase(Phase::Generating));
        }
        self.content.push_str(text);
        if utf16_len(&self.content) > ANSWER_CHARS {
            return Err(Error::new(t("aiAnswerLimit")));
        }
        (self.listener)(Update::Text(text.to_owned()));
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use super::*;

    fn read(provider: Provider, chunks: &[&str]) -> (Result<String>, Vec<String>) {
        let shown = Mutex::new(Vec::new());
        let listener = |update: Update| {
            if let Update::Text(text) = update {
                shown.lock().unwrap().push(text);
            }
        };
        let mut reader = StreamReader::new(provider, &listener);
        let result = chunks
            .iter()
            .try_for_each(|chunk| reader.push(chunk.as_bytes()))
            .and_then(|()| reader.finish());
        (result, shown.into_inner().unwrap())
    }

    fn delta(text: &str) -> String {
        format!(
            "data: {}\r\n\r\n",
            serde_json::json!({ "choices": [{ "delta": { "content": text } }] })
        )
    }

    #[test]
    fn hides_thinking_split_across_chunks() {
        let chunks = ["Chào <th", "ink>bí mật</thi", "NK> bạn", " <3", " nhé"].map(delta);
        let mut chunks: Vec<&str> = chunks.iter().map(String::as_str).collect();
        chunks.push("data: [DONE]\n\n");
        let (result, shown) = read(Provider::OpenAi, &chunks);
        assert_eq!(result.unwrap(), "Chào  bạn <3 nhé");
        assert_eq!(shown.concat(), "Chào  bạn <3 nhé");
    }

    #[test]
    fn joins_characters_split_across_chunks() {
        let line = r#"{"message":{"content":"điểm"},"done":true}"#.as_bytes();
        let listener = |_: Update| {};
        let mut reader = StreamReader::new(Provider::Ollama, &listener);
        for byte in line {
            reader.push(&[*byte]).unwrap();
        }
        assert_eq!(reader.finish().unwrap(), "điểm");
    }

    #[test]
    fn rejects_broken_streams() {
        let failures = [
            read(Provider::OpenAi, &[&delta("nửa câu")]),
            read(Provider::OpenAi, &["data: {oops\n\n"]),
            read(Provider::OpenAi, &["event: error\ndata: {}\n\n"]),
            read(Provider::Ollama, &["{\"error\":\"x\"}\n"]),
            read(Provider::OpenAi, &[&"x".repeat(MAX_LINE_BYTES + 1)]),
            read(Provider::OpenAi, &[&delta(&"x".repeat(ANSWER_CHARS + 1))]),
        ]
        .map(|(result, _)| result.unwrap_err().to_string());
        let expected = [
            "aiDisconnected",
            "aiInvalidStream",
            "aiIncomplete",
            "aiIncomplete",
            "aiStreamLimit",
            "aiAnswerLimit",
        ]
        .map(t);
        assert_eq!(failures, expected);
    }
}
