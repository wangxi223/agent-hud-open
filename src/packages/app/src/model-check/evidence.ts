import type { SessionCall, SessionMessage } from "@agent-hud/protocol";

export type Profile = "gpt" | "gemini" | "numbers";

export function suggestedProfile(model: string): Profile | null {
  if (/gemini/i.test(model)) return "gemini";
  if (/claude|sonnet|opus|haiku/i.test(model)) return "numbers";
  if (/gpt-/i.test(model)) return "gpt";
  return null;
}

export function knownModel(value: unknown) {
  if (typeof value !== "string") return null;
  const model = value.trim();
  return !model || /^(unknown|<synthetic>|auto|n\/a)$/i.test(model)
    ? null
    : model;
}

// Core returns the latest page first. Never count a child's model as its parent's.
export function recentModels(calls: unknown[], source: string) {
  const own = calls.filter((entry): entry is SessionCall => {
    if (!entry || typeof entry !== "object") return false;
    const call = entry as Partial<SessionCall> & { source?: string };
    return (
      call.own === true &&
      !call.subagent &&
      (!call.source || call.source === source)
    );
  });
  const models = own.map((call) => knownModel(call.model));
  return {
    latest: models[0] ?? null,
    distinct: [...new Set(models.filter((m): m is string => !!m))],
  };
}

export function probeReply(messages: SessionMessage[], prompt: string) {
  const normalize = (s: string) => s.trim().replaceAll("\r\n", "\n");
  const last = messages.findLastIndex((m) => m.isPrompt || m.role === "user");
  if (
    last < 0 ||
    !messages[last].isPrompt ||
    messages[last].role !== "user" ||
    normalize(messages[last].text ?? "") !== normalize(prompt)
  )
    return null;
  const replies = messages
    .slice(last + 1)
    .filter((m) => m.role === "assistant" && m.text?.trim());
  return replies.length === 1 && !replies[0].toolCall ? replies[0].text : null;
}
