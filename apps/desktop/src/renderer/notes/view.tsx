import type { AppView } from "../shell/view-registry";
import { NotesScreen } from "./NotesScreen";

export const view: AppView = {
  id: "notes",
  label: "筆記",
  section: "library",
  order: 30,
  icon: "M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h4",
  render: ({ navigate }) => (
    <NotesScreen
      onOpenLibrary={() => {
        navigate("library");
      }}
      onOpenReader={() => {
        navigate("reader");
      }}
    />
  ),
};
