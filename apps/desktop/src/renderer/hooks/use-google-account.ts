import { useCallback, useEffect, useState } from "react";
import type { GoogleAccountStatus } from "../../shared/bridge";

export interface GoogleAccount {
  readonly account: GoogleAccountStatus | null;
  readonly error: string | null;
  readonly signIn: () => Promise<void>;
  readonly signOut: () => Promise<void>;
  readonly openDrive: () => Promise<void>;
}

export function useGoogleAccount(): GoogleAccount {
  const [account, setAccount] = useState<GoogleAccountStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    window.kowhai.google
      .status()
      .then((loaded) => {
        if (active) {
          setAccount(loaded);
        }
      })
      .catch((reason: unknown) => {
        setError(String(reason));
      });
    return () => {
      active = false;
    };
  }, []);

  const run = useCallback(async (action: () => Promise<GoogleAccountStatus>) => {
    try {
      setAccount(await action());
    } catch (reason) {
      setError(String(reason));
    }
  }, []);

  const signIn = useCallback(async () => {
    setAccount((current) => ({ state: "signing-in", message: "Finish signing in in your browser.", email: current?.email ?? "" }));
    await run(() => window.kowhai.google.signIn());
  }, [run]);

  const signOut = useCallback(() => run(() => window.kowhai.google.signOut()), [run]);

  const openDrive = useCallback(() => run(() => window.kowhai.google.openDrive()), [run]);

  return { account, error, signIn, signOut, openDrive };
}
