import type { AppView } from "../shell/view-registry";
import { FindPapersScreen } from "./FindPapersScreen";

export const view: AppView = {
  id: "find-papers",
  label: "找論文",
  section: "work",
  order: 20,
  render: () => <FindPapersScreen />,
};
