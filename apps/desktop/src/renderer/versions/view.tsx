import type { AppView } from "../shell/view-registry";
import { VersionsScreen } from "./VersionsScreen";

export const view: AppView = {
  id: "versions",
  label: "版本",
  section: "end",
  order: 10,
  icon: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 7.5V12l3 2",
  render: () => <VersionsScreen />,
};
