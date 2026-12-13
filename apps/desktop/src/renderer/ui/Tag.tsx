import type { ReactNode } from "react";
import { classes } from "./classes";

export type TagTone = "neutral" | "person" | "agent" | "success" | "danger";

export interface TagProps {
  readonly tone?: TagTone;
  readonly children: ReactNode;
}

export function Tag({ tone = "neutral", children }: TagProps) {
  return <span className={classes("k-tag", `k-tag-${tone}`)}>{children}</span>;
}
