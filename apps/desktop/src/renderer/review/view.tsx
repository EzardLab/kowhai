import type { AppView } from "../shell/view-registry";
import { ReviewScreen } from "./ReviewScreen";

export const view: AppView = {
  id: "review",
  label: "待確認",
  section: "work",
  order: 10,
  render: () => <ReviewScreen />,
};
