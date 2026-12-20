import { useEffect, useEffectEvent, useState } from "react";
import { carriesFiles } from "../library/drop-pdfs";

export interface FileDragOver {
  readonly place: string | null;
}

export type PlaceAt = (target: EventTarget | null) => string | null;
export type TakeFiles = (files: readonly File[], place: string | null) => void;

export function useFileDrop(enabled: boolean, placeAt: PlaceAt, onDrop: TakeFiles): FileDragOver | null {
  const [over, setOver] = useState<FileDragOver | null>(null);
  const place = useEffectEvent(placeAt);
  const take = useEffectEvent(onDrop);
  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    let depth = 0;
    const holdsFiles = (event: DragEvent): DataTransfer | null => {
      const transfer = event.dataTransfer;
      return transfer !== null && carriesFiles(transfer.types) ? transfer : null;
    };
    const onOver = (event: DragEvent) => {
      const transfer = holdsFiles(event);
      if (transfer === null) {
        return;
      }
      event.preventDefault();
      transfer.dropEffect = "copy";
      const at = place(event.target);
      setOver((current) => (current?.place === at ? current : { place: at }));
    };
    const onEnter = (event: DragEvent) => {
      if (holdsFiles(event) !== null) {
        depth += 1;
        onOver(event);
      }
    };
    const onLeave = (event: DragEvent) => {
      if (holdsFiles(event) === null) {
        return;
      }
      depth = Math.max(0, depth - 1);
      if (depth === 0) {
        setOver(null);
      }
    };
    const onDropped = (event: DragEvent) => {
      const transfer = holdsFiles(event);
      if (transfer === null) {
        return;
      }
      event.preventDefault();
      depth = 0;
      setOver(null);
      take(Array.from(transfer.files), place(event.target));
    };
    const onEnd = () => {
      depth = 0;
      setOver(null);
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDropped);
    window.addEventListener("dragend", onEnd);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDropped);
      window.removeEventListener("dragend", onEnd);
    };
  }, [enabled]);
  return enabled ? over : null;
}
