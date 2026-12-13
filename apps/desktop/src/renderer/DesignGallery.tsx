import { useState, type ReactNode } from "react";
import { annotationColors, colors } from "./design/tokens";
import { AnnotationItem, Button, CaptureCard, PaperRow, ReaderMark, ReviewBadge, Tag, TextField } from "./ui";

type ThemeChoice = "system" | "light" | "dark";

const themeLabels: Readonly<Record<ThemeChoice, string>> = { system: "System", light: "Light", dark: "Dark" };

function chooseTheme(choice: ThemeChoice): void {
  const root = document.documentElement;
  if (choice === "system") {
    delete root.dataset["theme"];
  } else {
    root.dataset["theme"] = choice;
  }
}

function Section({ id, title, children }: { readonly id: string; readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="gallery-section" data-testid={id}>
      <h2 className="text-heading">{title}</h2>
      {children}
    </section>
  );
}

export function DesignGallery() {
  const [theme, setTheme] = useState<ThemeChoice>("system");
  const [selected, setSelected] = useState(0);

  const pick = (choice: ThemeChoice) => {
    chooseTheme(choice);
    setTheme(choice);
  };

  return (
    <div className="gallery" data-testid="design-gallery">
      <div className="gallery-bar">
        <span className="text-title">Design system</span>
        <div className="gallery-themes" role="group" aria-label="Theme">
          {(["system", "light", "dark"] as const).map((choice) => (
            <Button
              key={choice}
              size="sm"
              variant={theme === choice ? "primary" : "secondary"}
              aria-pressed={theme === choice}
              data-testid={`theme-${choice}`}
              onClick={() => {
                pick(choice);
              }}
            >
              {themeLabels[choice]}
            </Button>
          ))}
        </div>
      </div>

      <Section id="gallery-colors" title="Colours">
        <div className="gallery-swatches">
          {colors.map((token) => (
            <div key={token.name} className="gallery-swatch">
              <span className="gallery-swatch-chip" style={{ background: `var(--${token.name})` }} />
              <span className="text-mono">{token.name}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section id="gallery-type" title="Type">
        <p className="text-display gallery-tight">閱讀，一起。Read together.</p>
        <p className="text-title gallery-tight">論文庫 Library</p>
        <p className="text-paper-title gallery-tight">反應器數位分身的降階模型：回顧與展望</p>
        <p className="text-body gallery-tight">人與 AI 在同一篇論文上標註、討論、確認重點。People and agents annotate the same paper.</p>
        <p className="text-small gallery-tight">Lee, Kim · Nuclear Engineering and Design · 2024</p>
        <p className="text-mono gallery-tight">10.1016/j.nucengdes.2024.113201</p>
      </Section>

      <Section id="gallery-buttons" title="Buttons">
        <div className="gallery-row">
          <Button variant="primary">匯入論文</Button>
          <Button>開啟 PDF</Button>
          <Button variant="quiet">取消</Button>
          <Button variant="danger">刪除</Button>
          <Button variant="primary" disabled>
            處理中
          </Button>
          <Button variant="primary" size="sm">
            確認
          </Button>
          <Button size="sm">編輯</Button>
        </div>
      </Section>

      <Section id="gallery-fields" title="Fields">
        <div className="gallery-grid">
          <TextField label="DOI 或 arXiv" placeholder="10.1016/… 或 2401.01234" hint="會從 Crossref 或 arXiv 取得書目資料" />
          <TextField label="DOI 或 arXiv" defaultValue="10.9999/none" error="找不到這篇論文，請檢查 DOI" />
        </div>
      </Section>

      <Section id="gallery-tags" title="Tags, readers and review states">
        <div className="gallery-row">
          <Tag>核能</Tag>
          <Tag tone="person">我的標註</Tag>
          <Tag tone="agent">AI 摘要</Tag>
          <Tag tone="success">已讀</Tag>
          <Tag tone="danger">缺 PDF</Tag>
          <ReaderMark reader="person" label="Ezard" />
          <ReaderMark reader="agent" label="Claude" />
          <ReviewBadge state="pending">待確認</ReviewBadge>
          <ReviewBadge state="confirmed">已確認</ReviewBadge>
          <ReviewBadge state="rejected">已退回</ReviewBadge>
        </div>
        <div className="gallery-row">
          {annotationColors.map((color) => (
            <mark key={color} className={`k-highlight k-highlight-${color}`}>
              {color.replace("anno-", "")}
            </mark>
          ))}
        </div>
      </Section>

      <Section id="gallery-papers" title="Paper rows">
        <div className="gallery-list">
          {[
            { title: "反應器數位分身的降階模型：回顧與展望", authors: "李明, 金秀賢", venue: "Nucl. Eng. Des.", year: 2024, tags: ["數位分身", "ROM"], personCount: 6, agentCount: 14, pendingCount: 3 },
            { title: "Coupled CFD and system codes for lead-cooled fast reactors", authors: "W. Ma, P. Olsson", venue: "Ann. Nucl. Energy", year: 2026, tags: ["CFD"], personCount: 2, agentCount: 5, pendingCount: 0 },
          ].map((paper, index) => (
            <PaperRow
              key={paper.title}
              {...paper}
              pendingLabel={(count) => `${count} 筆待確認`}
              selected={selected === index}
              onSelect={() => {
                setSelected(index);
              }}
            />
          ))}
        </div>
      </Section>

      <Section id="gallery-annotations" title="Annotations">
        <div className="gallery-grid">
          <AnnotationItem color="anno-gold" reader="person" author="Ezard" page="第 3 頁" quote="The reduced-order model reproduces the coolant temperature within 1.2 K." note="跟我們的 OpenFOAM 結果比對看看" />
          <AnnotationItem
            color="anno-blue"
            reader="agent"
            author="Claude"
            page="第 5 頁"
            quote="POD modes are trained on 40 transient runs."
            note="訓練資料只有 40 組暫態，外插可能不準。"
            pending
            status={<ReviewBadge state="pending">待確認</ReviewBadge>}
          />
        </div>
      </Section>

      <Section id="gallery-captures" title="AI capture review">
        <div className="gallery-grid">
          <CaptureCard
            field="研究方法"
            value="以 POD 降階模型取代 CFD 做即時預測"
            state="pending"
            stateLabel="待確認"
            source={{ quote: "we train a proper orthogonal decomposition model on 40 transients", where: "第 4 頁，第 2 段" }}
            actions={
              <>
                <Button variant="primary" size="sm">
                  確認
                </Button>
                <Button size="sm">編輯</Button>
                <Button variant="quiet" size="sm">
                  退回
                </Button>
              </>
            }
          />
          <CaptureCard field="發表年份" value="2024" state="confirmed" stateLabel="已確認" source={{ quote: "Received 12 March 2024", where: "第 1 頁" }} />
        </div>
      </Section>
    </div>
  );
}
