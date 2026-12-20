import type { GoogleAccountStatus } from "../../shared/bridge";
import type { LibraryNote } from "../hooks/use-library-note";
import { useGoogleAccount } from "../hooks/use-google-account";
import { useSyncOverview } from "../hooks/use-sync-overview";
import { Button, Icon } from "../ui";
import { describeRemote, describeSchedule, describeSync } from "./sync-status";

function GoogleControls(props: {
  readonly account: GoogleAccountStatus | null;
  readonly onSignIn: () => void;
  readonly onSignOut: () => void;
  readonly onOpenDrive: () => void;
}) {
  const { account } = props;
  if (account === null || account.state === "unavailable") {
    return null;
  }
  return (
    <div className="sync-row" data-testid="google-account" data-state={account.state}>
      {account.state === "signed-in" ? (
        <>
          {account.email === "" ? null : (
            <span className="sync-muted" data-testid="google-email">
              已登入 {account.email}
            </span>
          )}
          <Button data-testid="google-open-drive" title="在瀏覽器打開 Kowhai 的雲端資料夾" onClick={props.onOpenDrive}>
            <Icon name="folder" size={14} />
            打開 Google Drive
          </Button>
          <Button data-testid="google-sign-out" onClick={props.onSignOut}>
            登出 Google
          </Button>
        </>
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
  const schedule = useSyncOverview();
  const shownError = error ?? google.error ?? schedule.error;
  const scheduleLines = describeSchedule(schedule.overview, schedule.now);
  const remote = describeRemote(status);
  return (
    <section className="screen sync-screen" aria-label="同步" data-testid="sync-screen">
      <div className="screen-head">
        <h1 className="text-title">同步</h1>
        <p className="sync-muted">書庫存在這台電腦上，再透過 Google Drive 或同步資料夾和其他電腦合併。</p>
      </div>
      <div className="sync-card">
        <div className="sync-row">
          <span className="text-label">狀態</span>
          <span
            data-testid="sync-status"
            data-state={status?.state ?? "loading"}
            data-mode={status?.mode ?? "loading"}
            data-problem={status?.problem ?? status?.papers?.problem ?? ""}
            title={status?.message ?? ""}
          >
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
            <Icon name="refresh" size={14} />
            立即同步
          </Button>
        </div>
        {remote === "" ? null : (
          <div className="sync-muted" data-testid="sync-remote" data-mode={status?.mode ?? "loading"}>
            {remote}
          </div>
        )}
        {scheduleLines.length === 0 ? null : (
          <div className="sync-schedule sync-muted" data-testid="sync-schedule">
            {scheduleLines.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </div>
        )}
        <label className="sync-row sync-auto">
          <input
            type="checkbox"
            data-testid="auto-sync"
            checked={schedule.overview?.autoSync ?? false}
            disabled={schedule.overview === null || status?.mode === "off"}
            onChange={(event) => {
              schedule.setAutoSync(event.target.checked);
            }}
          />
          <span>自動同步：編輯後幾秒內同步，平常每分鐘一次</span>
        </label>
        <GoogleControls
          account={google.account}
          onSignIn={() => {
            void google.signIn().then(refreshStatus);
          }}
          onSignOut={() => {
            void google.signOut().then(refreshStatus);
          }}
          onOpenDrive={() => {
            void google.openDrive().then(refreshStatus);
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
        <p className="sync-muted">在這裡打字，幾秒後會自動同步（也可以按「立即同步」），可以確認兩台電腦會合併同一份筆記。正式的筆記在之後的版本加入。</p>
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
