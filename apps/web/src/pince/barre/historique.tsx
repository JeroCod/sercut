import React from "react";
import { useEditor } from "@/editor/use-editor";
import { invokeAction } from "@/actions";
import { ToolbarButton } from "@/timeline/components/timeline-toolbar";
import { ArrowTurnBackwardIcon, ArrowTurnForwardIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

export function BoutonsHistorique(): React.ReactElement {
  const peutAnnuler = useEditor((e) => e.command.canUndo());
  const peutRetablir = useEditor((e) => e.command.canRedo());

  return (
    <>
      <span data-pince-annuler className="inline-flex">
        <ToolbarButton
          icon={<HugeiconsIcon icon={ArrowTurnBackwardIcon} />}
          tooltip="Annuler"
          action="undo"
          disabled={!peutAnnuler}
          onClick={({ event }) => { event.stopPropagation(); invokeAction("undo"); }}
        />
      </span>
      <span data-pince-retablir className="inline-flex">
        <ToolbarButton
          icon={<HugeiconsIcon icon={ArrowTurnForwardIcon} />}
          tooltip="Rétablir"
          action="redo"
          disabled={!peutRetablir}
          onClick={({ event }) => { event.stopPropagation(); invokeAction("redo"); }}
        />
      </span>
    </>
  );
}
