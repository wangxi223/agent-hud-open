//! Keep requested settings separate from explicit routing events, even on resume.
use crate::transcript::live::LiveLog;
use serde_json::{json, Value};

fn identifier(value: &Value) -> Option<&str> {
    value
        .as_str()
        .filter(|s| !s.is_empty() && s.len() <= 128 && !s.chars().any(char::is_control))
}

impl LiveLog {
    pub(super) fn observe_codex_model(&mut self, kind: &str, payload: &Value, at: i64) {
        let Some(turn) = self
            .turns
            .back()
            .filter(|turn| turn.running && at >= turn.started.unwrap_or(i64::MIN))
        else {
            return;
        };
        if let Some(id) = payload["thread_id"].as_str() {
            if self.session_id.as_deref() != Some(id) {
                return;
            }
        }
        let id = payload["turn_id"].as_str();
        if id.is_some() && id != turn.id.as_deref() {
            return;
        }
        if kind == "turn_context" {
            let Some(model) = identifier(&payload["model"]) else {
                self.model_evidence = None;
                return;
            };
            let evidence = self.model_evidence.get_or_insert_with(|| json!({}));
            if evidence["requested"] != model {
                *evidence = json!({"requested": model});
            }
            evidence["effort"] = json!(identifier(&payload["effort"]));
            return;
        }
        let Some(evidence) = self.model_evidence.as_mut() else {
            return;
        };
        let Some(to) = identifier(&payload["to_model"]) else {
            return;
        };
        if identifier(&payload["from_model"]) != evidence["requested"].as_str() {
            return;
        }
        if let Some(previous) = evidence["reported"].as_str() {
            if previous != to {
                evidence["multiple"] = json!(true);
            }
        }
        evidence["reported"] = json!(to);
        evidence["kind"] = json!("reroute");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn route_is_bound_to_the_current_request() {
        let mut live = LiveLog::default();
        let line = |kind: &str, payload: Value| {
            json!({"timestamp":"2026-12-18T00:00:00Z", "type":kind, "payload":payload})
        };
        live.codex(&line(
            "event_msg",
            json!({"type":"task_started","turn_id":"a"}),
        ));
        live.codex(&line(
            "turn_context",
            json!({"turn_id":"a","model":"m1","effort":"high"}),
        ));
        let route = |turn: &str, to: &str| {
            line(
                "event_msg",
                json!({"type":"model_reroute","turn_id":turn,"from_model":"m1","to_model":to}),
            )
        };
        live.codex(&route("old", "wrong"));
        assert!(live.model_evidence.as_ref().unwrap()["reported"].is_null());
        live.codex(&route("a", "m2"));
        assert_eq!(live.model_evidence.as_ref().unwrap()["reported"], "m2");
        live.codex(&route("a", "m3"));
        assert_eq!(live.model_evidence.as_ref().unwrap()["multiple"], true);
        live.codex(&line(
            "event_msg",
            json!({"type":"task_started","turn_id":"b"}),
        ));
        assert!(live.model_evidence.is_none());
    }
}
