use std::{
    sync::Arc,
    time::{Duration, Instant},
};

use reqwest::{
    Client, ClientBuilder, StatusCode,
    header::{COOKIE, HeaderMap, HeaderValue, ORIGIN, REFERER},
    redirect::Policy,
};
use serde_json::Value;

use super::{cookies::CookieStore, endpoint::Endpoint, session::Snapshot};
use crate::core::{
    debug_env,
    error::{Error, Result},
    logger,
};

const API_HOST: &str = "apiv3.uneti.edu.vn";
const TIMEOUT: Duration = Duration::from_secs(15);
const SITE_ORIGIN: &str = "https://support.uneti.edu.vn";
const SITE_REFERER: &str = "https://support.uneti.edu.vn/";
const USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36";

pub struct Api {
    client: Client,
    cookies: Arc<CookieStore>,
}

impl Api {
    pub fn new(cookies: Arc<CookieStore>) -> Self {
        let mut headers = HeaderMap::new();
        headers.insert(ORIGIN, HeaderValue::from_static(SITE_ORIGIN));
        headers.insert(REFERER, HeaderValue::from_static(SITE_REFERER));
        let builder = Client::builder()
            .user_agent(USER_AGENT)
            .default_headers(headers)
            .redirect(Policy::none())
            .https_only(true)
            .timeout(TIMEOUT);
        let client = with_test_server(builder).build().expect("http client");
        Self { client, cookies }
    }

    pub async fn get(
        &self,
        endpoint: Endpoint,
        params: &[(&str, &str)],
        snapshot: &Snapshot,
    ) -> Result<Value> {
        let label = endpoint.label();
        snapshot.ensure_active()?;
        let cookie = self.cookies.header().ok_or_else(|| {
            Error::AuthExpired(format!("No cookies available when calling {label}"))
        })?;
        tokio::select! {
            () = snapshot.cancelled() => Err(Error::SessionChanged),
            result = self.request(endpoint, params, &cookie) => result.inspect_err(|error| {
                logger::warn(format!("[api] {label} failed: {error}"));
            }),
        }
    }

    pub async fn get_optional(
        &self,
        endpoint: Endpoint,
        params: &[(&str, &str)],
        snapshot: &Snapshot,
    ) -> Result<Option<Value>> {
        match self.get(endpoint, params, snapshot).await {
            Ok(value) => Ok(Some(value)),
            Err(Error::Message(_)) if !snapshot.is_cancelled() => Ok(None),
            Err(error) => Err(error),
        }
    }

    async fn request(
        &self,
        endpoint: Endpoint,
        params: &[(&str, &str)],
        cookie: &str,
    ) -> Result<Value> {
        let label = endpoint.label();
        let started = Instant::now();
        let response = self
            .client
            .get(endpoint.url(params))
            .header(COOKIE, cookie)
            .send()
            .await
            .map_err(describe_network_error)?;
        let status = response.status();
        logger::debug(format!(
            "[api] {label} -> {} ({}ms)",
            status.as_u16(),
            started.elapsed().as_millis()
        ));
        if status == StatusCode::UNAUTHORIZED {
            return Err(Error::AuthExpired(format!(
                "Session expired when calling {label}"
            )));
        }
        if !status.is_success() {
            return Err(Error::new(format!(
                "HTTP {} when calling {label}",
                status.as_u16()
            )));
        }
        let body = response.bytes().await.map_err(describe_network_error)?;
        let data: Value = serde_json::from_slice(&body)
            .map_err(|_| Error::new(format!("Invalid JSON response from {label}")))?;
        if data.is_array() || data["body"].is_array() || data["data"].is_array() {
            Ok(data)
        } else {
            Err(Error::new(format!(
                "Invalid response envelope from {label}"
            )))
        }
    }
}

fn with_test_server(builder: ClientBuilder) -> ClientBuilder {
    match debug_env::var("UNETI_TEST_SERVER").and_then(|address| address.parse().ok()) {
        Some(address) => builder
            .resolve(API_HOST, address)
            .danger_accept_invalid_certs(true),
        None => builder,
    }
}

fn describe_network_error(error: reqwest::Error) -> Error {
    if error.is_timeout() {
        Error::new("Request timed out")
    } else {
        Error::new(format!("Network error: {}", error.without_url()))
    }
}
