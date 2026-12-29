use std::sync::Arc;

use serde_json::{Value, json};

use crate::{
    ai::client::{Configuration, Connection},
    core::{
        error::{Error, Result},
        i18n::t,
        js,
    },
    storage::{secret, settings::Settings},
};

const CONNECTION: &str = "aiConnectionV2";
const CREDENTIAL: &str = "aiCredential";
const SERVER: &str = "server";
const CUSTOM: &str = "custom";

pub struct Connections {
    settings: Arc<Settings>,
}

impl Connections {
    pub fn new(settings: Arc<Settings>) -> Self {
        Self { settings }
    }

    pub fn mode(&self) -> &'static str {
        if self.settings.get(CONNECTION)["mode"] == CUSTOM {
            CUSTOM
        } else {
            SERVER
        }
    }

    pub fn custom(&self) -> Value {
        match &self.settings.get(CONNECTION)["custom"] {
            Value::Null => json!({ "provider": "openai", "endpoint": "", "model": "" }),
            custom => custom.clone(),
        }
    }

    pub fn is_configured(&self) -> bool {
        let custom = self.custom();
        self.mode() == SERVER
            || ["endpoint", "model"]
                .iter()
                .all(|key| js::truthy(&custom[*key]))
    }

    pub fn has_api_key(&self) -> bool {
        let saved = self.settings.get(CREDENTIAL);
        !saved.is_null() && saved["endpoint"] == self.custom()["endpoint"]
    }

    pub fn current(&self) -> Result<Connection> {
        if self.mode() == SERVER {
            return Ok(Connection::server());
        }
        self.with_saved_key(Connection::parse(&self.custom())?)
    }

    pub fn draft(&self, draft: &Value) -> Result<Connection> {
        match Configuration::parse(draft)? {
            Configuration::Server => Ok(Connection::server()),
            Configuration::Custom {
                connection,
                clear_key,
            } if clear_key || connection.api_key.is_some() => Ok(connection),
            Configuration::Custom { connection, .. } => self.with_saved_key(connection),
        }
    }

    fn with_saved_key(&self, connection: Connection) -> Result<Connection> {
        let saved = self.settings.get(CREDENTIAL);
        if saved["endpoint"] != connection.endpoint {
            return Ok(connection);
        }
        let sealed = saved["encrypted"].as_str().unwrap_or_default();
        let api_key = secret::decrypt(sealed).map_err(|_| Error::new(t("aiKeyUnavailable")))?;
        Ok(Connection {
            api_key: Some(api_key),
            ..connection
        })
    }

    pub fn save(&self, configuration: &Value) -> Result<()> {
        let (mode, custom) = match Configuration::parse(configuration)? {
            Configuration::Server => (SERVER, self.custom()),
            Configuration::Custom {
                connection,
                clear_key,
            } => {
                match &connection.api_key {
                    Some(api_key) if !clear_key => self.settings.set(
                        CREDENTIAL,
                        json!({
                            "endpoint": connection.endpoint,
                            "encrypted": secret::encrypt(api_key)?,
                        }),
                    )?,
                    _ if clear_key => self.forget_api_key()?,
                    _ => {}
                }
                (CUSTOM, serde_json::to_value(connection)?)
            }
        };
        self.settings
            .set(CONNECTION, json!({ "mode": mode, "custom": custom }))
    }

    pub fn forget_api_key(&self) -> Result<()> {
        self.settings.remove(CREDENTIAL)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::testing::TempDir;

    #[test]
    fn keeps_the_api_key_encrypted_and_tied_to_its_endpoint() {
        let dir = TempDir::new();
        let path = dir.path().join("config.json");
        let connections = Connections::new(Arc::new(Settings::open(path.clone())));
        assert!(connections.is_configured() && connections.current().unwrap().is_server());

        let custom = |endpoint: &str| json!({ "endpoint": endpoint, "model": "m" });
        let mut with_key = custom("https://a.com/v1");
        with_key["apiKey"] = "secret-key".into();
        connections.save(&with_key).unwrap();
        assert!(connections.has_api_key());
        assert_eq!(
            connections.current().unwrap().api_key.as_deref(),
            Some("secret-key")
        );
        assert!(
            !std::fs::read_to_string(path)
                .unwrap()
                .contains("secret-key")
        );

        let other = connections.draft(&custom("https://b.com/v1")).unwrap();
        assert_eq!(other.api_key, None);
        connections.save(&custom("https://a.com/v1")).unwrap();
        assert!(connections.has_api_key());

        let mut without_key = custom("https://a.com/v1");
        without_key["clearKey"] = true.into();
        connections.save(&without_key).unwrap();
        assert!(!connections.has_api_key());
    }
}
