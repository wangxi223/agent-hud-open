import type { SessionCall, SessionMessage } from "@agent-hud/protocol";

export type Profile = "gpt" | "gemini" | "dubias" | "numbers";

export function suggestedProfile(model: string): Profile | null {
  if (/gemini/i.test(model)) return "gemini";
  if (
    /deepseek|kimi|glm|qwen|minimax|grok|mimo|seed|step|hy4|muse|openpangu|swe|ergo|claude-fable/i.test(
      model,
    )
  )
    return "dubias";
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

function isThinking(message: SessionMessage) {
  return (
    message.kind === "thinking" ||
    (typeof message.id === "string" && message.id.endsWith(":thinking"))
  );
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
  const after = messages.slice(last + 1);
  if (after.some((m) => m.role === "assistant" && m.toolCall)) return null;
  const replies = after.filter(
    (m) => m.role === "assistant" && !isThinking(m) && m.text?.trim(),
  );
  return replies.length === 1 ? replies[0].text : null;
}
