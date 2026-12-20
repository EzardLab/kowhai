import type { AppView } from "../shell/view-registry";
import { ComparisonsScreen } from "./ComparisonsScreen";

export const view: AppView = {
  id: "comparisons",
  label: "比較表",
  section: "work",
  order: 30,
  icon: "M4 5h16v14H4zM4 10h16M4 15h16M10 5v14",
  render: ({ navigate }) => (
    <ComparisonsScreen
      onOpenReader={() => {
        navigate("reader");
      }}
    />
  ),
};
