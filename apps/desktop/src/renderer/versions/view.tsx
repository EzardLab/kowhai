import type { AppView } from "../shell/view-registry";
import { VersionsScreen } from "./VersionsScreen";

export const view: AppView = {
  id: "versions",
  label: "版本",
  section: "end",
  order: 10,
  render: () => <VersionsScreen />,
};
