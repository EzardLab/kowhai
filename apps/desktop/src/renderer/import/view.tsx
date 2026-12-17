import type { AppView } from "../shell/view-registry";
import { ImportScreen } from "./ImportScreen";

export const view: AppView = {
  id: "import",
  label: "匯入",
  section: "library",
  order: 20,
  icon: "M12 3v11M7.5 9.5L12 14l4.5-4.5M4 16v4h16v-4",
  render: ({ navigate }) => (
    <ImportScreen
      onOpenLibrary={() => {
        navigate("library");
      }}
    />
  ),
};
