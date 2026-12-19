import { classes } from "../ui/classes";

export type PanelView = "marks" | "note";

const views: readonly { readonly id: PanelView; readonly label: string }[] = [
  { id: "marks", label: "標註與論點" },
  { id: "note", label: "筆記" },
];

export function PanelTabs({ view, onView }: { readonly view: PanelView; readonly onView: (view: PanelView) => void }) {
  return (
    <div className="panel-tabs" role="group" aria-label="側欄內容">
      {views.map((each) => (
        <button
          key={each.id}
          type="button"
          className={classes("panel-tab", each.id === view && "panel-tab-on")}
          aria-pressed={each.id === view}
          data-testid={`reader-panel-${each.id}`}
          onClick={() => {
            onView(each.id);
          }}
        >
          {each.label}
        </button>
      ))}
    </div>
  );
}
