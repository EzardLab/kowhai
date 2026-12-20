import { useRef } from "react";
import { useDismiss } from "../hooks/use-dismiss";
import { IconButton } from "../ui";
import { keyPlatform, shortcutSections } from "./shortcuts";
import "./shortcut-sheet.css";

export function ShortcutSheet({ platform, onClose }: { readonly platform: string; readonly onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  useDismiss(true, panel, onClose);
  const keysOn = keyPlatform(platform);
  return (
    <div className="shortcut-backdrop">
      <div ref={panel} className="shortcut-sheet" role="dialog" aria-modal="true" aria-labelledby="shortcut-sheet-title" data-testid="shortcut-sheet" data-platform={keysOn}>
        <div className="shortcut-sheet-head">
          <h2 id="shortcut-sheet-title" className="text-heading">
            快捷鍵
          </h2>
          <IconButton icon="close" label="關閉" hint="Esc" data-testid="shortcut-sheet-close" autoFocus onClick={onClose} />
        </div>
        <div className="shortcut-sheet-body">
          {shortcutSections.map((section) => (
            <section key={section.id} className="shortcut-section" aria-label={section.title} data-testid={`shortcut-section-${section.id}`}>
              <p className="text-label">{section.title}</p>
              <dl className="shortcut-list">
                {section.rows.map((row) => (
                  <div key={row.id} className="shortcut-row" data-testid={`shortcut-${row.id}`}>
                    <dt className="shortcut-what">{row.what}</dt>
                    <dd className="shortcut-keys">
                      {row.keys[keysOn].map((key) => (
                        <kbd key={key} className="shortcut-key">
                          {key}
                        </kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
