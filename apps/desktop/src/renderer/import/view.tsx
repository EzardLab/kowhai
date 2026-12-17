import type { AppView } from "../shell/view-registry";
import { ImportScreen } from "./ImportScreen";

export const view: AppView = {
  id: "import",
  label: "匯入",
  section: "library",
  order: 20,
  render: ({ navigate }) => (
    <ImportScreen
      onOpenLibrary={() => {
        navigate("library");
      }}
    />
  ),
};
