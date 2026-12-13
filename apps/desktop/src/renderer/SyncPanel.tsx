import type { SyncStatus } from "../shared/bridge";
import { useLibraryNote } from "./hooks/use-library-note";

function describe(status: SyncStatus | null): string {
  if (status === null) {
    return "Loading";
  }
  if (status.mode === "off") {
    return "Sync is off";
  }
  if (status.state === "never") {
    return "Not synced yet";
  }
  if (status.state === "syncing") {
    return "Syncing";
  }
  return status.state === "ok" ? status.message : `Sync failed: ${status.message}`;
}

export function SyncPanel() {
  const { note, status, error, setNote, syncNow } = useLibraryNote();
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
        <span data-testid="sync-status" data-state={status?.state ?? "loading"}>
          {describe(status)}
        </span>
      </div>
      {error === null ? null : (
        <p role="alert" data-testid="sync-error">
          {error}
        </p>
      )}
    </section>
  );
}
