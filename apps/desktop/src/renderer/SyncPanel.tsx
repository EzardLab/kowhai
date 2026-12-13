import type { GoogleAccountStatus, SyncStatus } from "../shared/bridge";
import { useGoogleAccount } from "./hooks/use-google-account";
import { useLibraryNote } from "./hooks/use-library-note";

function describe(status: SyncStatus | null): string {
  if (status === null) {
    return "Loading";
  }
  if (status.mode === "off") {
    return "Sync is off";
  }
  if (status.state === "never") {
    return status.mode === "drive" ? "Signed in to Google Drive, not synced yet" : "Not synced yet";
  }
  if (status.state === "syncing") {
    return "Syncing";
  }
  return status.state === "ok" ? status.message : `Sync failed: ${status.message}`;
}

function GoogleControls(props: {
  readonly account: GoogleAccountStatus | null;
  readonly onSignIn: () => void;
  readonly onSignOut: () => void;
}) {
  const { account } = props;
  if (account === null || account.state === "unavailable") {
    return null;
  }
  return (
    <div className="sync-row" data-testid="google-account" data-state={account.state}>
      {account.state === "signed-in" ? (
        <button type="button" data-testid="google-sign-out" onClick={props.onSignOut}>
          Sign out of Google
        </button>
      ) : (
        <button type="button" data-testid="google-sign-in" disabled={account.state === "signing-in"} onClick={props.onSignIn}>
          Sign in with Google
        </button>
      )}
      {account.message === "" ? null : <span data-testid="google-message">{account.message}</span>}
    </div>
  );
}

export function SyncPanel() {
  const { note, status, error, setNote, syncNow, refreshStatus } = useLibraryNote();
  const google = useGoogleAccount();
  const shownError = error ?? google.error;
  return (
    <section className="sync-panel" aria-label="Sync test note">
      <h2>Test note</h2>
      <textarea
        data-testid="test-note"
        value={note ?? ""}
        disabled={note === null}
        rows={4}
        onChange={(event) => {
          setNote(event.target.value);
        }}
      />
      <div className="sync-row">
        <button
          type="button"
          data-testid="sync-now"
          disabled={status === null || status.mode === "off" || status.state === "syncing"}
          onClick={syncNow}
        >
          Sync now
        </button>
        <span data-testid="sync-status" data-state={status?.state ?? "loading"} data-mode={status?.mode ?? "loading"}>
          {describe(status)}
        </span>
      </div>
      <GoogleControls
        account={google.account}
        onSignIn={() => {
          void google.signIn().then(refreshStatus);
        }}
        onSignOut={() => {
          void google.signOut().then(refreshStatus);
        }}
      />
      {shownError === null ? null : (
        <p role="alert" data-testid="sync-error">
          {shownError}
        </p>
      )}
    </section>
  );
}
