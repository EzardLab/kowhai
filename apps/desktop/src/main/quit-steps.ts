export interface QuitStep {
  readonly name: string;
  readonly run: () => Promise<void>;
}

export async function runQuitSteps(steps: readonly QuitStep[], onError: (name: string, error: unknown) => void): Promise<void> {
  for (const step of steps) {
    try {
      await step.run();
    } catch (error) {
      onError(step.name, error);
    }
  }
}
