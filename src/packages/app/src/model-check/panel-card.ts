import type { PanelLayout, PanelNode } from "@agent-hud/protocol";
import type { Translate } from "@agent-hud/ui/format";

export const cardId = "agent-model-check-v3";
const versions = [cardId, "agent-model-check-v2", "codex-model-check-v1"];

export function modelCardId(layout: PanelLayout) {
  const sections: readonly string[] = layout.sections ?? [];
  return versions.find((id) => sections.includes(id) && layout.custom?.[id]);
}

// Upgrade the old companion's standard card for display only. Preserve the
// user's saved layout so switching back to the upstream build stays possible.
export function liveModelLayout(
  layout: PanelLayout,
  t: Translate,
): PanelLayout {
  const id = modelCardId(layout);
  if (!id || id === cardId) return layout;
  const old = layout.custom?.[id];
  if (
    old?.hidden ||
    old?.type !== "column" ||
    old.children?.[1]?.type !== "repeat" ||
    !["sessions", "agents"].includes(String(old.children[1].over))
  )
    return layout;
  return {
    ...layout,
    custom: { ...layout.custom, [id]: { ...old, ...modelCard(t), id } },
  };
}

// Use normal panel controls so the card can be moved, hidden and edited
// like other custom sections. Only placeholders are saved, never a session id.
export function modelCard(t: Translate): PanelNode {
  const note = (text: string, field: string): PanelNode => ({
    type: "text",
    style: "caption",
    color: "secondary",
    text,
    when: { value: field, present: true },
  });
  const entry: PanelNode = {
    type: "column",
    gap: "small",
    children: [
      {
        type: "row",
        align: "spread",
        children: [
          {
            type: "row",
            gap: "small",
            children: [
              { type: "logo", agent: "{agent.id}", size: "small" },
              {
                type: "text",
                style: "body",
                text: "{agent.name} · {session.modelId}",
                onClick: { open: "session", session: "{session.id}" },
              },
            ],
          },
          {
            type: "text",
            color: "secondary",
            style: "caption",
            text: "{session.updatedAt} · " + t("Copy ID"),
            onClick: { copy: "{session.id}" },
          },
        ],
      },
      note(
        t("Requested model") +
          " · {session.requestedModel} / {session.reasoningEffort}",
        "{session.requestedModel}",
      ),
      note(
        t("Last route target") + " · {session.routeTarget}",
        "{session.routeTarget}",
      ),
      note(
        t("Assistant response model") + " · {session.assistantModel}",
        "{session.assistantModel}",
      ),
    ],
  };
  return {
    id: cardId,
    type: "column",
    gap: "small",
    children: [
      {
        type: "row",
        align: "spread",
        children: [
          {
            type: "text",
            text: t("Model check") + "  ›",
            style: "body",
            onClick: { open: "settings", page: "model-check" },
          },
          {
            type: "text",
            text: t("Up to two recent sessions per agent"),
            style: "caption",
            color: "secondary",
          },
        ],
      },
      {
        type: "repeat",
        over: "agents",
        sort: "-sessions",
        limit: 20,
        children: [
          {
            type: "repeat",
            over: "sessions",
            where: { agent: "{agent.id}" },
            sort: "-updatedAt",
            limit: 2,
            children: [entry],
          },
        ],
      },
      {
        type: "text",
        text: t("Client records only. Open Model check to test a fingerprint."),
        style: "caption",
        color: "secondary",
        onClick: { open: "settings", page: "model-check" },
      },
    ],
  };
}

export function withModelCard(
  layout: PanelLayout,
  show: boolean,
  t: Translate,
): PanelLayout {
  const previous = modelCardId(layout);
  if (!show && !previous) return layout;
  const custom = { ...layout.custom };
  // Keep unlisted optional sections unlisted. Naming them would enable them.
  const sections: string[] = [
    ...(layout.sections ?? ["blocks", "tokens", "sessions"]),
  ];
  const position = previous
    ? sections.indexOf(previous)
    : sections.indexOf("blocks") + 1;
  if (previous) {
    sections.splice(position, 1);
    delete custom[previous];
  }
  if (show) {
    sections.splice(position, 0, cardId);
    custom[cardId] = modelCard(t);
  }
  return { ...layout, sections: sections as PanelLayout["sections"], custom };
}
