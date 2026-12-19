import { useRef } from "react";

const keyboardStep = 10;

export interface DragHandleProps<Result> {
  readonly className: string;
  readonly label: string;
  readonly hint: string;
  readonly testId: string;
  readonly smallest: number;
  readonly value: number | undefined;
  readonly grab: (handle: HTMLElement) => (by: number) => Result;
  readonly onRelease: (result: Result) => void;
  readonly onReset: () => void;
}

interface Drag<Result> {
  readonly fromX: number;
  readonly move: (by: number) => Result;
  readonly moved: { readonly result: Result } | null;
}

export function DragHandle<Result>({ className, label, hint, testId, smallest, value, grab, onRelease, onReset }: DragHandleProps<Result>) {
  const dragRef = useRef<Drag<Result> | null>(null);
  return (
    <span
      className={className}
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={smallest}
      aria-valuenow={value}
      title={hint}
      data-testid={testId}
      onPointerDown={(event) => {
        if (event.button !== 0) {
          return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        dragRef.current = { fromX: event.clientX, move: grab(event.currentTarget), moved: null };
      }}
      onPointerMove={(event) => {
        const drag = dragRef.current;
        if (drag === null || (drag.moved === null && event.clientX === drag.fromX)) {
          return;
        }
        dragRef.current = { ...drag, moved: { result: drag.move(event.clientX - drag.fromX) } };
      }}
      onLostPointerCapture={() => {
        const moved = dragRef.current?.moved ?? null;
        dragRef.current = null;
        if (moved !== null) {
          onRelease(moved.result);
        }
      }}
      onDoubleClick={onReset}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
          return;
        }
        event.preventDefault();
        onRelease(grab(event.currentTarget)(event.key === "ArrowLeft" ? -keyboardStep : keyboardStep));
      }}
    />
  );
}
