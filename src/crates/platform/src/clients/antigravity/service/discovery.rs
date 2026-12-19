//! Finding the running services: each language server's ports, kept once one
//! answers `GetUserStatus` with its token.
use super::{running, Endpoint, Service};
use agent_hud_core::l10n::tr;
use reqwest::header::HeaderValue;
use serde_json::json;
use std::{
    sync::PoisonError,
    time::{Duration, Instant},
};

impl Service {
    pub(super) fn discover(&self, fresh: bool, strict: bool) -> Result<Vec<Endpoint>, String> {
        let _guard = self.resolve.lock().unwrap_or_else(PoisonError::into_inner);
        if !fresh {
            let state = self.state.lock().unwrap_or_else(PoisonError::into_inner);
            if !state.endpoints.is_empty() && (!strict || state.complete) {
                return Ok(state.endpoints.clone());
            }
            if state
                .failed_at
                .is_some_and(|at| at.elapsed() < Duration::from_secs(5))
            {
                return Err(tr!(
                    "Start and sign in to Antigravity to use its local service"
                ));
            }
        }
        let servers = running::servers()?;
        let expected = servers.len();
        let found = self.verify_servers(servers);
        let complete = found.len() == expected;
        let mut state = self.state.lock().unwrap_or_else(PoisonError::into_inner);
        state.endpoints = found.clone();
        state.complete = complete;
        state.failed_at = found.is_empty().then(Instant::now);
        if strict && !complete {
            return Err(tr!(
                "Not every running Antigravity service could be verified"
            ));
        }
        Ok(found)
    }

    pub(super) fn verify_servers(&self, servers: Vec<running::Server>) -> Vec<Endpoint> {
        let deadline = Instant::now() + Duration::from_secs(20);
        let mut found = Vec::new();
        for server in servers {
            if Instant::now() >= deadline {
                break;
            }
            let ports = crate::os::listening_ports(server.pid).unwrap_or_default();
            let candidates = candidates_for(&server, &ports);
            for (scheme, port, token) in candidates {
                if Instant::now() >= deadline {
                    break;
                }
                let Ok(mut csrf) = HeaderValue::from_str(&token) else {
                    continue;
                };
                csrf.set_sensitive(true);
                let endpoint = Endpoint {
                    scheme,
                    port,
                    pid: server.pid,
                    csrf,
                    client: server.client,
                };
                let handshake = json!({"metadata":{"ideName":"antigravity","extensionName":"antigravity","locale":"en","ideVersion":"unknown"}});
                if self
                    .send(&endpoint, "GetUserStatus", &handshake)
                    .is_ok_and(|body| body["userStatus"].is_object())
                {
                    found.push(endpoint);
                    break;
                }
            }
        }
        found
    }
}

/// Candidate endpoints for one server among the `ports` it listens on:
/// the plain HTTP port the server's own file names first (since
/// Antigravity 2.42 it serves no HTTPS at all), then HTTPS on the
/// others, as `conversations::doors` does, plus any explicit extension port.
fn candidates_for(server: &running::Server, ports: &[u16]) -> Vec<(&'static str, u16, String)> {
    let mut candidates = ports
        .iter()
        .copied()
        .filter(|_| !server.token.is_empty())
        .map(|port| {
            if server.http == Some(port) {
                ("http", port, server.token.clone())
            } else {
                ("https", port, server.token.clone())
            }
        })
        .collect::<Vec<_>>();
    candidates.sort_by_key(|(scheme, ..)| *scheme != "http");
    if let Some((port, token)) = &server.extension {
        candidates.push(("http", *port, token.clone()));
    }
    candidates
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn antigravity_242_plain_http_port_is_tried_before_https() {
        let server = running::Server::of(7784, "tok", Some(50766));
        assert_eq!(
            candidates_for(&server, &[62637, 50766]),
            vec![
                ("http", 50766, "tok".to_owned()),
                ("https", 62637, "tok".to_owned()),
            ]
        );
    }

    #[test]
    fn server_without_http_port_uses_https_only() {
        let server = running::Server::of(1, "tok", None);
        assert_eq!(
            candidates_for(&server, &[5000, 5001]),
            vec![
                ("https", 5000, "tok".to_owned()),
                ("https", 5001, "tok".to_owned()),
            ]
        );
    }

    #[test]
    fn extension_port_is_appended_over_http() {
        let mut server = running::Server::of(1, "tok", Some(50766));
        server.extension = Some((50760, "ext".to_owned()));
        assert_eq!(
            candidates_for(&server, &[50766]),
            vec![
                ("http", 50766, "tok".to_owned()),
                ("http", 50760, "ext".to_owned()),
            ]
        );
    }
}
