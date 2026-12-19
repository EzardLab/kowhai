import { useState } from "react";
import { DragHandle } from "../ui/DragHandle";
import { draggedWidth, panelKinds, panelRoom, savedPanelWidth, savePanelWidth, showPanelWidth, type PanelId } from "./panel-widths";

export function PanelHandle({ panel }: { readonly panel: PanelId }) {
  const [width, setWidth] = useState(() => savedPanelWidth(panel));
  const { side, label, smallest } = panelKinds[panel];
  return (
    <DragHandle
      className={`panel-handle panel-handle-${side}`}
      label={`調整${label}的寬度`}
      hint="拖動調整寬度，按兩下恢復預設寬度"
      testId={`panel-resize-${panel}`}
      smallest={smallest}
      value={width}
      grab={(handle) => {
        const element = handle.parentElement;
        const box = element?.getBoundingClientRect();
        const content = (side === "left" ? element?.nextElementSibling : element?.previousElementSibling)?.getBoundingClientRect();
        const start = box?.width ?? smallest;
        const largest = box === undefined || content === undefined ? start : panelRoom(side, box, content);
        return (by) => {
          const next = draggedWidth({ side, start, by, smallest, largest });
          showPanelWidth(panel, next);
          return next;
        };
      }}
      onRelease={(next) => {
        setWidth(next);
        savePanelWidth(panel, next);
      }}
      onReset={() => {
        setWidth(undefined);
        showPanelWidth(panel, undefined);
        savePanelWidth(panel, undefined);
      }}
    />
  );
}
