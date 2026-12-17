import type { AppView } from "../shell/view-registry";
import { FindPapersScreen } from "./FindPapersScreen";

export const view: AppView = {
  id: "find-papers",
  label: "找論文",
  section: "work",
  order: 20,
  icon: "M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14zM20.5 20.5l-4.5-4.5",
  render: () => <FindPapersScreen />,
};
