import type { AppView } from "../shell/view-registry";
import { ReviewScreen } from "./ReviewScreen";

export const view: AppView = {
  id: "review",
  label: "待確認",
  section: "work",
  order: 10,
  icon: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM8.5 12.5l2.5 2.5 4.5-5",
  render: ({ navigate }) => (
    <ReviewScreen
      onOpenReader={() => {
        navigate("reader");
      }}
    />
  ),
};
