import { useEffect, useState } from "react";

export interface PassingMessage {
  readonly text: string;
  readonly failed: boolean;
}

export function usePassingMessage(showFor: number): readonly [PassingMessage | null, (message: PassingMessage | null) => void] {
  const [message, setMessage] = useState<PassingMessage | null>(null);
  useEffect(() => {
    if (message === null || message.failed) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setMessage(null);
    }, showFor);
    return () => {
      window.clearTimeout(timer);
    };
  }, [message, showFor]);
  return [message, setMessage];
}
