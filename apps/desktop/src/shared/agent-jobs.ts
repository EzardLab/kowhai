export type JobStart = { readonly ok: true; readonly taskId: string; readonly place?: number } | { readonly ok: false; readonly message: string };

export const agentJobChannels = {
  findPapers: "jobs:find-papers",
  extractClaims: "jobs:extract-claims",
  summarize: "jobs:summarize",
  compareFill: "jobs:compare-fill",
} as const;
