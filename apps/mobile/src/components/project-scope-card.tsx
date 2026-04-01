import { Card, Heading, InlineRow, ListRow, Muted, Pill } from "./primitives";
import type { ProjectLocationModel } from "../lib/project-detail";

type ProjectScopeCardProps = {
  model: ProjectLocationModel;
  showSelectedPath?: boolean;
  title: string;
};

export function ProjectScopeCard({
  model,
  showSelectedPath = true,
  title,
}: ProjectScopeCardProps) {
  return (
    <Card compact variant="subtle">
      <InlineRow>
        <Heading level={3}>{title}</Heading>
        <Pill tone="primary">{model.projectRootLabel}</Pill>
      </InlineRow>
      <Muted>{model.projectRootDetail}</Muted>
      {showSelectedPath ? (
        <ListRow
          detail={model.selectedPathDetail}
          title={model.selectedPathLabel}
          titleMono={model.hasSelectedPath}
          trailing={<Pill tone={model.selectedPathTone}>{model.selectedPathStatusLabel}</Pill>}
        />
      ) : null}
      <ListRow
        detail={model.commandFocusDetail}
        title={model.commandFocusLabel}
        titleMono={model.commandFocusStatusLabel === "directory focus"}
        trailing={<Pill tone={model.commandFocusTone}>{model.commandFocusStatusLabel}</Pill>}
      />
    </Card>
  );
}
