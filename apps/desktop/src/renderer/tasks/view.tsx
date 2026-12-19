import type { AppView } from "../shell/view-registry";
import { TasksScreen } from "./TasksScreen";

export const view: AppView = {
  id: "tasks",
  label: "任務",
  section: "work",
  order: 10,
  icon: "M4 6l1.5 1.5L8 5M4 12.5L5.5 14 8 11.5M4 19l1.5 1.5L8 18M11.5 6.5H20M11.5 13H20M11.5 19.5H20",
  render: ({ navigate }) => (
    <TasksScreen
      onOpenReader={() => {
        navigate("reader");
      }}
    />
  ),
};
