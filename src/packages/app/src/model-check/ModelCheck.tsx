import { useState } from "react";
import { useT } from "@agent-hud/ui/format-context";
import { useSessions, useSessionDetail } from "../lib/use-sessions";
import {
  Page,
  Section,
  Row,
  Pill,
  type SettingsPaneProps,
} from "../settings/SettingsPrimitives";
import { Menu, SmallButton } from "../settings/SettingsControls";
import { knownModel, recentModels, suggestedProfile } from "./evidence";
import { FingerprintTest } from "./FingerprintTest";
import "./model-check.css";

export function ModelCheck({
  snapshot,
  action,
  active = true,
}: SettingsPaneProps) {
  const t = useT();
  const [source, setSource] = useState("");
  const [picked, pick] = useState("");
  const [search, setSearch] = useState("");
  const query = {
    scope: "all" as const,
    ...(source ? { source } : {}),
    ...(search ? { search } : {}),
  };
  const history = useSessions(
    query,
    snapshot.sessionsRevision ?? 0,
    active,
    action,
  );
  const page = history.page;
  const sources = page?.sources ?? [
    ...new Set(snapshot.sessions.map((s) => s.source)),
  ];
  const rows =
    page?.key === JSON.stringify(query)
      ? page.items
      : !page && !search
        ? snapshot.sessions.filter((s) => !source || source === s.source)
        : [];
  const session = picked ? rows.find((row) => row.id === picked) : rows[0];
  const { detail, error, retry, loading } = useSessionDetail(
    session?.id ?? null,
    session,
    active,
    action,
    null,
    undefined,
    true,
  );
  const current =
    detail &&
    !error &&
    detail.session.id === session?.id &&
    detail.session.source === session.source
      ? detail
      : null;
  const evidence = session?.modelEvidence ?? current?.session.modelEvidence;
  const calls = recentModels(current?.calls ?? [], session?.source ?? "");
  const model = knownModel(session?.model);
  const reported = knownModel(evidence?.reported);
  const requested = knownModel(evidence?.requested);
  const unknown = t("Not recorded");
  const profile = suggestedProfile(reported ?? model ?? calls.latest ?? "");
  return (
    <Page>
      <Section
        title={t("Session evidence")}
        action={
          <SmallButton
            onClick={() => {
              history.retry();
              retry();
            }}
          >
            {t("Refresh")}
          </SmallButton>
        }
        footer={t(
          "Logs show what the client recorded. A missing route event or matching names cannot verify the server model.",
        )}
      >
        <Row title={t("Agent")}>
          <Menu
            label={t("Agent")}
            value={source || "*"}
            change={(value) => {
              setSource(value === "*" ? "" : value);
              pick("");
            }}
            options={[
              ["*", t("All agents")],
              ...sources.map((s): [string, string] => [s, s]),
            ]}
            width={185}
          />
        </Row>
        <Row
          title={t("Session")}
          subtitle={session?.title}
          detail={
            session &&
            [
              session.client || session.source,
              new Date(session.updatedAt).toLocaleString(),
            ].join(" · ")
          }
          below={
            <div className="model-check-search">
              <input
                type="search"
                aria-label={t("Find a session")}
                placeholder={t("Find a session")}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  pick("");
                }}
              />
              {page?.nextOffset != null && (
                <SmallButton
                  disabled={history.loadingMore || history.updating}
                  onClick={() => void history.loadMore()}
                >
                  {t("Load more")}
                </SmallButton>
              )}
            </div>
          }
        >
          <Menu
            label={t("Session")}
            value={picked || "*"}
            change={(v) => pick(v === "*" ? "" : v)}
            width={210}
            options={[
              ["*", t("Latest session")],
              ...rows.map((s): [string, string] => [
                s.id,
                s.source + " · " + (s.title || s.id).slice(0, 60),
              ]),
            ]}
          />
        </Row>
        {(history.error || error) && (
          <Row
            title={t("Could not read session records. Refresh to try again.")}
          />
        )}
        {session ? (
          <>
            <Row title={t("Session model")} subtitle={model ?? unknown}>
              {evidence?.kind === "reroute" && (
                <Pill tone="orange" dot>
                  {t("Reroute recorded")}
                </Pill>
              )}
            </Row>
            {requested && (
              <Row
                title={t("Requested model")}
                subtitle={[requested, evidence?.effort]
                  .filter(Boolean)
                  .join(" · ")}
              />
            )}
            <Row
              title={
                evidence?.kind === "reroute"
                  ? t("Last route target")
                  : t("Assistant response model")
              }
              subtitle={reported ?? unknown}
            >
              {evidence?.multiple && (
                <Pill tone="orange">{t("Multiple targets")}</Pill>
              )}
            </Row>
            <Row
              title={t("Latest own call")}
              subtitle={loading ? t("Loading…") : (calls.latest ?? unknown)}
              detail={
                calls.distinct.length > 1
                  ? calls.distinct.join(" · ")
                  : undefined
              }
            >
              {calls.distinct.length > 1 && (
                <Pill tone="orange">{t("Multiple recent models")}</Pill>
              )}
            </Row>
          </>
        ) : (
          <Row
            title={
              history.loading || history.updating
                ? t("Loading…")
                : t("No matching session")
            }
          />
        )}
      </Section>
      <FingerprintTest
        key={source}
        suggested={profile}
        messages={current?.messages ?? []}
      />
    </Page>
  );
}
