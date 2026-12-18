import type { PanelLayout } from "@agent-hud/protocol";
import { useT } from "@agent-hud/ui/format-context";
import { usePerform } from "../settings/agents/use-perform";
import { Row, Section } from "../settings/SettingsPrimitives";
import { SmallButton } from "../settings/SettingsControls";
import { cardId, modelCardId, withModelCard } from "./panel-card";

export function PanelCardSetting({
  layout,
  onLayout,
}: {
  layout: PanelLayout;
  onLayout: (layout: PanelLayout) => Promise<unknown>;
}) {
  const t = useT();
  const { pending, error, perform } = usePerform();
  const id = modelCardId(layout);
  return (
    <Section title={t("Model check")} footer={error}>
      <Row
        title={t("Model check card")}
        subtitle={
          id && id !== cardId
            ? t("Replace the old snapshot with live records from each agent.")
            : t(
                "Show each agent’s two most recent sessions, model IDs and available routing evidence.",
              )
        }
      >
        <SmallButton
          disabled={pending}
          onClick={() =>
            void perform(() =>
              onLayout(withModelCard(layout, id !== cardId, t)),
            )
          }
        >
          {id === cardId
            ? t("Remove card")
            : id
              ? t("Update card")
              : t("Add card")}
        </SmallButton>
      </Row>
    </Section>
  );
}
