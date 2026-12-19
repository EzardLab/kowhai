export interface Bounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface WindowPlace {
  readonly bounds: Bounds;
  readonly maximized: boolean;
}

const smallestSide = 200;

function wholeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value);
}

export function parseWindowPlace(text: string): WindowPlace | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const { x, y, width, height, maximized } = value as Record<string, unknown>;
  if (!wholeNumber(x) || !wholeNumber(y) || !wholeNumber(width) || !wholeNumber(height) || width < smallestSide || height < smallestSide) {
    return undefined;
  }
  return { bounds: { x, y, width, height }, maximized: maximized === true };
}

export function formatWindowPlace({ bounds, maximized }: WindowPlace): string {
  const { x, y, width, height } = bounds;
  return `${JSON.stringify({ x, y, width, height, maximized })}\n`;
}
