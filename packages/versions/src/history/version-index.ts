import { z } from "zod";

export const versionReasons = ["manual", "auto", "before-restore"] as const;

export const versionCountsSchema = z.strictObject({
  members: z.number().int().nonnegative(),
  papers: z.number().int().nonnegative(),
  annotations: z.number().int().nonnegative(),
  verifiedClaims: z.number().int().nonnegative(),
  notes: z.number().int().nonnegative(),
});

export const versionInfoSchema = z.strictObject({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/),
  createdAt: z.string().min(1),
  reason: z.enum(versionReasons),
  label: z.string().optional(),
  stateVector: z.string(),
  commit: z.string().regex(/^[0-9a-f]{40}$/).optional(),
  counts: versionCountsSchema,
});

export const versionIndexSchema = z.strictObject({
  format: z.literal("kowhai-versions"),
  formatVersion: z.literal(1),
  versions: z.array(versionInfoSchema),
});

export type VersionReason = (typeof versionReasons)[number];
export type VersionCounts = z.infer<typeof versionCountsSchema>;
export type VersionInfo = z.infer<typeof versionInfoSchema>;
export type VersionIndex = z.infer<typeof versionIndexSchema>;
