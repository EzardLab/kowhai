export interface TipBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface TipSize {
  readonly width: number;
  readonly height: number;
}

export interface TipPlace {
  readonly left: number;
  readonly top: number;
  readonly side: "below" | "above";
}

const gap = 6;
const margin = 4;

export function placeTip(anchor: TipBox, tip: TipSize, viewport: TipSize): TipPlace {
  const below = anchor.top + anchor.height + gap;
  const fitsBelow = below + tip.height <= viewport.height - margin;
  const above = anchor.top - gap - tip.height;
  const side = fitsBelow || above < margin ? "below" : "above";
  const centred = anchor.left + anchor.width / 2 - tip.width / 2;
  const left = Math.max(margin, Math.min(centred, viewport.width - margin - tip.width));
  return { left, top: side === "below" ? below : above, side };
}
