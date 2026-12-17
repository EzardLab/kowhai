import { useState } from "react";
import type { VersionSummary } from "../../shared/versions";
import { useVersions, type VersionsBusy } from "../hooks/use-versions";
import { Button, Tag, TextField } from "../ui";
import { countsText, exportText, reasonName, restoreText, versionTime, versionTitle } from "./describe";
import "./versions.css";

function VersionItem(props: {
  readonly version: VersionSummary;
  readonly latest: boolean;
  readonly confirming: boolean;
  readonly busy: VersionsBusy;
  readonly onAsk: () => void;
  readonly onCancel: () => void;
  readonly onRestore: () => void;
}) {
  const { version, latest, confirming, busy } = props;
  return (
    <li className="versions-item" data-testid="version-item" data-reason={version.reason} data-version={version.id}>
      <div className="versions-item-text">
        <span className="versions-item-title">
          <span className="text-label" data-testid="version-title">
            {versionTitle(version)}
          </span>
          {version.label === undefined ? null : <Tag>{reasonName(version.reason)}</Tag>}
          {latest ? <Tag tone="success">最新</Tag> : null}
        </span>
        <span className="versions-muted">
          {versionTime(version.createdAt)} · {countsText(version.counts)}
        </span>
      </div>
      {confirming ? (
        <>
          <span>回到這一版？現在的書庫會先存成備份。</span>
          <Button variant="danger" size="sm" data-testid="version-restore-confirm" disabled={busy !== null} onClick={props.onRestore}>
            回到這一版
          </Button>
          <Button variant="quiet" size="sm" data-testid="version-restore-cancel" onClick={props.onCancel}>
            取消
          </Button>
        </>
      ) : (
        <Button size="sm" data-testid="version-restore" disabled={busy !== null} onClick={props.onAsk}>
          回到這一版
        </Button>
      )}
    </li>
  );
}

export function VersionsScreen() {
  const { versions, busy, error, save, restore, exportFolder } = useVersions();
  const [label, setLabel] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  return (
    <section className="screen versions-screen" aria-label="版本" data-testid="versions-screen">
      <div className="screen-head">
        <h1 className="text-title">版本</h1>
        <p className="versions-muted">書庫每 10 分鐘和每次開啟時自動存一版，也可以手動存。任何一版都可以回去，回去前現在的書庫會先存成備份。</p>
      </div>
      <div className="versions-card">
        <div className="versions-row">
          <TextField
            label="這一版的名稱（可不填）"
            data-testid="version-label"
            value={label}
            maxLength={200}
            onChange={(event) => {
              setLabel(event.target.value);
            }}
          />
          <Button
            variant="primary"
            data-testid="version-save"
            disabled={busy !== null}
            onClick={() => {
              void save(label).then(() => {
                setLabel("");
                setMessage("已存成新的一版。");
              });
            }}
          >
            存成新的一版
          </Button>
          <Button
            data-testid="export-folder"
            disabled={busy !== null}
            onClick={() => {
              void exportFolder().then((outcome) => {
                if (outcome !== null) {
                  setMessage(exportText(outcome));
                }
              });
            }}
          >
            匯出到資料夾…
          </Button>
        </div>
        <p className="versions-muted">匯出會在你選的資料夾裡建立 kowhai-library：每篇論文一個資料夾，加上 BibTeX 和 CSL JSON。待確認的 AI 內容不會匯出。</p>
        {message === null ? null : (
          <p className="versions-message" role="status" data-testid="versions-message">
            {message}
          </p>
        )}
        {error === null ? null : (
          <p className="versions-error" role="alert" data-testid="versions-error">
            {error}
          </p>
        )}
      </div>
      <div className="versions-card">
        <span className="text-label">時間軸</span>
        {versions === null ? (
          <p className="versions-muted">載入中…</p>
        ) : versions.length === 0 ? (
          <p className="versions-muted" data-testid="versions-empty">
            還沒有任何版本。
          </p>
        ) : (
          <ul className="versions-list" data-testid="versions-list">
            {versions.map((version, index) => (
              <VersionItem
                key={version.id}
                version={version}
                latest={index === 0}
                confirming={confirming === version.id}
                busy={busy}
                onAsk={() => {
                  setConfirming(version.id);
                }}
                onCancel={() => {
                  setConfirming(null);
                }}
                onRestore={() => {
                  void restore(version.id).then((outcome) => {
                    setConfirming(null);
                    if (outcome !== null) {
                      setMessage(restoreText(outcome, versions));
                    }
                  });
                }}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
