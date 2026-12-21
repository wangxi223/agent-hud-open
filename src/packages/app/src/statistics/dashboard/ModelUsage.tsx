import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { HUDArtwork as HUDLogo } from "@agent-hud/hud/HUDArtwork";
import type { StatisticsResponse } from "@agent-hud/protocol";
import { share } from "@agent-hud/ui/format";
import { useFormat, useT } from "@agent-hud/ui/format-context";
import {
  compact,
  integer,
  kindLabel,
  modelColor,
  number,
  plain,
  row,
  truncate,
  type StatsTheme,
} from "../StatsTheme";
import { costText } from "../cost-text";
import { ModelBar } from "../ModelList";
import { Swatch } from "../StatsParts";
import { modelUsageRows } from "./model";
import { Panel } from "./Panel";
import type { Pending } from "./pending";
import { Bar } from "./Placeholder";

const INITIAL_SHOWN = 8;

/** Per-model token breakdown across the active range and filters. Clicking a
 * model filters the Usage view to that model; clicking again clears it. */
export function ModelUsage({
  data,
  kindsLabel,
  selectedModels,
  setModels,
  pending,
  theme,
  light,
}: {
  data: StatisticsResponse | null;
  kindsLabel: string;
  selectedModels: string[] | null;
  setModels: Dispatch<SetStateAction<string[] | null>>;
  pending: Pending;
  theme: StatsTheme;
  light: boolean;
}) {
  const t = useT();
  const { language } = useFormat();
  const [expanded, setExpanded] = useState(false);
  const summary = useMemo(() => (data ? modelUsageRows(data) : null), [data]);
  const rows = summary?.rows ?? [];
  const total = summary?.total ?? 0;
  const maxTokens = summary?.maxTokens ?? 0;
  const shown = expanded ? rows : rows.slice(0, INITIAL_SHOWN);
  const hiddenCount = rows.length - shown.length;
  const columns = [
    "minmax(170px, 1.8fr)",
    "minmax(72px, 0.7fr)",
    "48px",
    "minmax(56px, 0.55fr)",
    "minmax(56px, 0.55fr)",
    ...(summary?.hasReasoning ? ["minmax(56px, 0.55fr)"] : []),
    ...(summary?.hasCacheWrite ? ["minmax(64px, 0.6fr)"] : []),
    "minmax(64px, 0.6fr)",
    "minmax(64px, 0.6fr)",
  ].join(" ");
  const toggleModel = (id: string) => {
    setModels((previous) =>
      previous?.length === 1 && previous[0] === id ? null : [id],
    );
  };
  return (
    <Panel
      area="models"
      pending={[pending]}
      theme={theme}
      title={t("By model")}
      meta={
        rows.length > 0
          ? `${kindsLabel} · ${t("Token usage per model · click a model to filter")}`
          : kindsLabel
      }
      actions={
        selectedModels !== null ? (
          <button
            type="button"
            onClick={() => setModels(null)}
            style={{ ...plain, fontSize: 11, color: theme.secondary }}
          >
            {t("Clear filter")}
          </button>
        ) : undefined
      }
    >
      {!data ? (
        <div style={{ display: "grid", gap: 10 }}>
          <Bar height={5} radius={3} theme={theme} />
          {[0, 1, 2, 3, 4].map((index) => (
            <div
              key={index}
              style={{
                display: "grid",
                gridTemplateColumns: "1.6fr 0.6fr 0.6fr 0.6fr",
                gap: 12,
                alignItems: "center",
              }}
            >
              <Bar width="72%" height={12} theme={theme} />
              <Bar width="55%" height={12} theme={theme} />
              <Bar width="55%" height={12} theme={theme} />
              <Bar width="50%" height={12} theme={theme} />
            </div>
          ))}
        </div>
      ) : rows.length === 0 ? (
        <span style={{ fontSize: 12, color: theme.secondary }}>
          {t("No recorded model usage in this range.")}
        </span>
      ) : (
        <div
          className="stats-model-table stats-reveal"
          style={{ ["--model-cols" as string]: columns }}
        >
          <ModelBar
            models={rows.map((entry) => entry.model)}
            total={total}
            theme={theme}
          />
          <div
            className="stats-model-head"
            style={{
              color: theme.secondary,
              borderBottom: `1px solid ${theme.divider}`,
            }}
          >
            <span>{t("Model")}</span>
            <span className="stats-model-num">{t("Tokens")}</span>
            <span className="stats-model-num">{t("Share")}</span>
            <span className="stats-model-num stats-model-extra">
              {kindLabel("input", language)}
            </span>
            <span className="stats-model-num stats-model-extra">
              {kindLabel("output", language)}
            </span>
            {summary?.hasReasoning && (
              <span className="stats-model-num stats-model-wide">
                {kindLabel("reasoning", language)}
              </span>
            )}
            {summary?.hasCacheWrite && (
              <span className="stats-model-num stats-model-wide">
                {kindLabel("cacheWrite", language)}
              </span>
            )}
            <span className="stats-model-num stats-model-extra">
              {kindLabel("cacheRead", language)}
            </span>
            <span className="stats-model-num stats-model-extra">
              {t("Cost")}
            </span>
          </div>
          <div style={{ display: "grid", gap: 2 }}>
            {shown.map(({ model, providerName }) => {
              const active = Boolean(selectedModels?.includes(model.id));
              const color = modelColor(model.id);
              const barPct =
                maxTokens > 0
                  ? Math.max(2, (model.selectedTokens / maxTokens) * 100)
                  : 0;
              const cost = costText(model.cost, language);
              const tooltip = [
                `${providerName} · ${model.name}`,
                `${t("Tokens")}: ${integer(model.selectedTokens)}`,
                `${kindLabel("input", language)}: ${integer(model.tokens.input)}`,
                `${kindLabel("output", language)}: ${integer(model.tokens.output)}`,
                ...(model.tokens.reasoning > 0
                  ? [
                      `${kindLabel("reasoning", language)}: ${integer(model.tokens.reasoning)}`,
                    ]
                  : []),
                ...(model.tokens.cacheWrite > 0
                  ? [
                      `${kindLabel("cacheWrite", language)}: ${integer(model.tokens.cacheWrite)}`,
                    ]
                  : []),
                `${kindLabel("cacheRead", language)}: ${integer(model.tokens.cacheRead)}`,
                `${t("Cost")}: ${cost}`,
              ].join("\n");
              return (
                <button
                  key={model.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleModel(model.id)}
                  title={tooltip}
                  className="stats-model-row"
                  style={{
                    ...plain,
                    background: active ? theme.segment : undefined,
                  }}
                >
                  <span className="stats-model-identity">
                    <span style={{ ...row, gap: 6, minWidth: 0 }}>
                      <Swatch color={color} />
                      <HUDLogo
                        source={model.provider}
                        size={13}
                        light={light}
                      />
                      <span
                        style={{ ...truncate, fontSize: 12, fontWeight: 500 }}
                      >
                        {model.name}
                      </span>
                      <span
                        className="stats-model-provider"
                        style={{
                          ...truncate,
                          fontSize: 11,
                          color: theme.secondary,
                        }}
                      >
                        {providerName}
                      </span>
                    </span>
                    <span
                      aria-hidden
                      className="stats-model-bar"
                      style={{ background: theme.track }}
                    >
                      <span
                        style={{
                          width: `${barPct}%`,
                          background: color,
                        }}
                      />
                    </span>
                  </span>
                  <span
                    className="stats-model-num"
                    style={{ ...number, fontSize: 12, fontWeight: 600 }}
                  >
                    {compact(model.selectedTokens)}
                  </span>
                  <span
                    className="stats-model-num"
                    style={{
                      ...number,
                      fontSize: 11,
                      color: theme.secondary,
                    }}
                  >
                    {total > 0 ? share(model.selectedTokens, total) : "—"}
                  </span>
                  <span
                    className="stats-model-num stats-model-extra"
                    style={{ ...number, fontSize: 11, color: theme.secondary }}
                  >
                    {compact(model.tokens.input)}
                  </span>
                  <span
                    className="stats-model-num stats-model-extra"
                    style={{ ...number, fontSize: 11, color: theme.secondary }}
                  >
                    {compact(model.tokens.output)}
                  </span>
                  {summary?.hasReasoning && (
                    <span
                      className="stats-model-num stats-model-wide"
                      style={{
                        ...number,
                        fontSize: 11,
                        color: theme.secondary,
                      }}
                    >
                      {model.tokens.reasoning > 0
                        ? compact(model.tokens.reasoning)
                        : "—"}
                    </span>
                  )}
                  {summary?.hasCacheWrite && (
                    <span
                      className="stats-model-num stats-model-wide"
                      style={{
                        ...number,
                        fontSize: 11,
                        color: theme.secondary,
                      }}
                    >
                      {model.tokens.cacheWrite > 0
                        ? compact(model.tokens.cacheWrite)
                        : "—"}
                    </span>
                  )}
                  <span
                    className="stats-model-num stats-model-extra"
                    style={{ ...number, fontSize: 11, color: theme.secondary }}
                  >
                    {model.tokens.cacheRead > 0
                      ? compact(model.tokens.cacheRead)
                      : "—"}
                  </span>
                  <span
                    className="stats-model-num stats-model-extra"
                    style={{ ...number, fontSize: 11, color: theme.secondary }}
                  >
                    {cost}
                  </span>
                  <span
                    className="stats-model-narrow-meta"
                    style={{ ...number, color: theme.secondary }}
                  >
                    {providerName} · {kindLabel("input", language)}{" "}
                    {compact(model.tokens.input)} ·{" "}
                    {kindLabel("output", language)}{" "}
                    {compact(model.tokens.output)}
                    {model.tokens.cacheRead > 0
                      ? ` · ${kindLabel("cacheRead", language)} ${compact(model.tokens.cacheRead)}`
                      : ""}
                    {cost !== "—" ? ` · ${cost}` : ""}
                  </span>
                </button>
              );
            })}
          </div>
          {rows.length > INITIAL_SHOWN && (
            <button
              type="button"
              onClick={() => setExpanded((value) => !value)}
              style={{
                ...plain,
                justifySelf: "start",
                fontSize: 11,
                color: theme.secondary,
                padding: "4px 6px",
              }}
            >
              {expanded
                ? t("Show less")
                : t("{{count}} more models", { count: hiddenCount })}
            </button>
          )}
        </div>
      )}
    </Panel>
  );
}
