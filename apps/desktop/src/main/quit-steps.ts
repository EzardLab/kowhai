export interface QuitStep {
  readonly name: string;
  readonly run: () => Promise<void>;
}

export interface QuitRequest {
  readonly preventDefault: () => void;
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

export function holdQuitUntilStepsEnd(options: {
  readonly steps: readonly QuitStep[];
  readonly onError: (name: string, error: unknown) => void;
  readonly quit: () => void;
}): (request: QuitRequest) => void {
  let phase: "idle" | "closing" | "done" = "idle";
  return (request) => {
    if (phase === "done") {
      return;
    }
    request.preventDefault();
    if (phase === "closing") {
      return;
    }
    phase = "closing";
    void runQuitSteps(options.steps, options.onError).finally(() => {
      phase = "done";
      options.quit();
    });
  };
}
