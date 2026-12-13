import type { GoogleAccountStatus } from "../../shared/bridge";
import type { LibraryNote } from "../hooks/use-library-note";
import { useGoogleAccount } from "../hooks/use-google-account";
import { Button } from "../ui";
import { describeSync } from "./sync-status";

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
        <Button data-testid="google-sign-out" onClick={props.onSignOut}>
          登出 Google
        </Button>
      ) : (
        <Button variant="primary" data-testid="google-sign-in" disabled={account.state === "signing-in"} onClick={props.onSignIn}>
          用 Google 登入
        </Button>
      )}
      {account.message === "" ? null : (
        <span className="sync-muted" data-testid="google-message">
          {account.message}
        </span>
      )}
    </div>
  );
}

export function SyncScreen({ library }: { readonly library: LibraryNote }) {
  const { note, status, error, setNote, syncNow, refreshStatus } = library;
  const google = useGoogleAccount();
  const shownError = error ?? google.error;
  return (
    <section className="screen sync-screen" aria-label="同步" data-testid="sync-screen">
      <div className="screen-head">
        <h1 className="text-title">同步</h1>
        <p className="sync-muted">書庫存在這台電腦上，再透過 Google Drive 或同步資料夾和其他電腦合併。</p>
      </div>
      <div className="sync-card">
        <div className="sync-row">
          <span className="text-label">狀態</span>
          <span data-testid="sync-status" data-state={status?.state ?? "loading"} data-mode={status?.mode ?? "loading"}>
            {describeSync(status)}
          </span>
          <Button
            className="sync-now"
            variant="primary"
            size="sm"
            data-testid="sync-now"
            disabled={status === null || status.mode === "off" || status.state === "syncing"}
            onClick={syncNow}
          >
            立即同步
          </Button>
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
          <p className="sync-error" role="alert" data-testid="sync-error">
            {shownError}
          </p>
        )}
      </div>
      <div className="sync-card">
        <label className="text-label" htmlFor="test-note">
          測試筆記
        </label>
        <p className="sync-muted">在這裡打字再按「立即同步」，可以確認兩台電腦會合併同一份筆記。正式的筆記在之後的版本加入。</p>
        <textarea
          id="test-note"
          className="sync-note"
          data-testid="test-note"
          value={note ?? ""}
          disabled={note === null}
          rows={4}
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
      </div>
    </section>
  );
}
