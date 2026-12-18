import { useState } from "react";
import type { SessionMessage } from "@agent-hud/protocol";
import { useT } from "@agent-hud/ui/format-context";
import { Row, Section, Pill } from "../settings/SettingsPrimitives";
import { Menu, SmallButton } from "../settings/SettingsControls";
import { probeReply, type Profile } from "./evidence";
import type { Result } from "./score";
import { generateChallenges } from "./vendor/challenge-browser.js";
import { generateChallenges as generateDubiasChallenges } from "./vendor/dubias/challenge-browser.js";
import pairs from "./vendor/probe.txt?raw";

const profiles = {
  gpt: "GPT · TraceOne",
  gemini: "Gemini · TraceOne",
  dubias: "All Families · Dubias (83)",
  numbers: "Claude / GPT · ModelTrace",
};

export function FingerprintTest({
  suggested,
  messages,
}: {
  suggested: Profile | null;
  messages: SessionMessage[];
}) {
  const t = useT();
  const [choice, setChoice] = useState<Profile | null>(null);
  const profile = choice ?? suggested;
  const [run, restart] = useState(0);
  return (
    <Section
      title={t("Offline fingerprint")}
      subtitle={t(
        "Test any agent. Results describe only the answers below and may be wrong for models outside the reference set.",
      )}
      footer={t(
        "Scoring stays on this device. Sending prompts yourself may use your agent quota. No API key is needed.",
      )}
    >
      <Row
        title={t("Reference set")}
        subtitle={
          profile === "numbers"
            ? t(
                "Three number sequences. Selected Claude and GPT models through GPT-6.2.",
              )
            : profile === "dubias"
              ? t(
                  "One to three integer sequences. 83 models across GPT, Claude, Gemini, DeepSeek, Qwen, GLM, Kimi, Grok and more.",
                )
              : profile
                ? profile === "gpt"
                  ? t("48 pairs. Selected GPT variants from 5.6 through 6.3.")
                  : t(
                      "48 pairs. Six Gemini routes from the Antigravity reference set.",
                    )
                : t(
                    "No matching reference set. Choose one only if the model family is supported.",
                  )
        }
      >
        <Menu
          label={t("Reference set")}
          width={213}
          value={profile ?? ""}
          placeholder={t("Choose a family")}
          change={(v) => setChoice(v as Profile)}
          options={Object.entries(profiles)}
        />
      </Row>
      {profile && (
        <Probe
          key={profile + run}
          profile={profile}
          messages={messages}
          pin={() => setChoice(profile)}
          reset={() => {
            restart(run + 1);
            setChoice(null);
          }}
        />
      )}
    </Section>
  );
}

function Probe({
  profile,
  messages,
  pin,
  reset,
}: {
  profile: Profile;
  messages: SessionMessage[];
  pin: () => void;
  reset: () => void;
}) {
  const t = useT();
  const [tasks] = useState(() =>
    profile === "numbers"
      ? generateChallenges(3)
      : profile === "dubias"
        ? generateDubiasChallenges(3)
        : [{ id: "pairs", prompt: pairs.trim(), expected_count: 48 }],
  );
  const [answers, update] = useState(() => tasks.map(() => ""));
  const [copied, mark] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, show] = useState<Result | null>(null);
  function edit(index: number, value: string) {
    pin();
    show(null);
    update((old) => old.map((a, i) => (i === index ? value : a)));
  }
  async function check() {
    pin();
    setBusy(true);
    show(null);
    try {
      const { score } = await import("./score");
      show(
        await score(
          profile,
          tasks.map((task, i) => ({
            text: answers[i],
            expected_count: task.expected_count,
          })),
        ),
      );
    } catch {
      show({ status: "error" });
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {tasks.map((task, i) => {
        const answer = probeReply(messages, task.prompt);
        const title = t("Test prompt") + " " + (i + 1) + " / " + tasks.length;
        return (
          <Row
            key={task.id}
            title={title}
            subtitle={
              i === 0
                ? t(
                    "Send each prompt unchanged in a new chat with the same model, without tools. Paste only its answer.",
                  )
                : undefined
            }
            below={
              <div className="model-check-sample">
                <details>
                  <summary>{t("View prompt")}</summary>
                  <pre>{task.prompt}</pre>
                </details>
                <textarea
                  aria-label={title}
                  value={answers[i]}
                  rows={3}
                  spellCheck={false}
                  disabled={busy}
                  placeholder={
                    profile === "numbers" || profile === "dubias"
                      ? task.expected_count + " " + t("integers from 1 to 355")
                      : t("Paste the 48 pairs as JSON")
                  }
                  onChange={(e) => edit(i, e.target.value)}
                />
                {answer && (
                  <SmallButton disabled={busy} onClick={() => edit(i, answer)}>
                    {t("Use matching session reply")}
                  </SmallButton>
                )}
              </div>
            }
          >
            <SmallButton
              onClick={async () => {
                pin();
                try {
                  await navigator.clipboard.writeText(task.prompt);
                  mark(i);
                } catch {
                  mark(-1);
                }
              }}
            >
              {copied === i ? t("Copied") : t("Copy prompt")}
            </SmallButton>
          </Row>
        );
      })}
      {copied === -1 && (
        <Row
          title={t(
            "Clipboard unavailable. Select the prompt under View prompt.",
          )}
        />
      )}
      <Row
        title={t("Fingerprint result")}
        subtitle={
          result?.status === "match"
            ? result.probability != null
              ? `${result.model} · ${(result.probability * 100).toFixed(1)}%`
              : result.model
            : result?.status === "invalid"
              ? result.reason === "not_model"
                ? t(
                    "The sequence looks programmatic or sorted rather than model-generated.",
                  )
                : t(
                    "Check the answer format, count and ranges. Use a fresh response for each prompt.",
                  )
              : result?.status === "unknown"
                ? t("Inconclusive. No candidate passed the reference checks.")
                : result?.status === "error"
                  ? t("Could not run the local classifier.")
                  : busy
                    ? t("Checking…")
                    : t("Awaiting answers")
        }
        detail={
          result?.status === "match" ? (
            <div className="model-check-result-detail">
              {result.top && result.top.length > 1 && (
                <span>
                  {result.top
                    .slice(1)
                    .map((c) =>
                      c.probability != null
                        ? `${c.model} ${(c.probability * 100).toFixed(1)}%`
                        : c.model,
                    )
                    .join(" · ")}
                </span>
              )}
              {result.partial && (
                <Pill tone="orange">{t("Partial sample")}</Pill>
              )}
              <Pill tone="blue">{t("Estimate only")}</Pill>
            </div>
          ) : undefined
        }
      >
        <SmallButton onClick={reset} disabled={busy}>
          {t("Reset")}
        </SmallButton>
        <SmallButton
          onClick={() => void check()}
          variant="default"
          disabled={
            busy ||
            (profile === "dubias"
              ? !answers.some((a) => a.trim())
              : answers.some((a) => !a.trim()))
          }
        >
          {t("Check locally")}
        </SmallButton>
      </Row>
    </>
  );
}
