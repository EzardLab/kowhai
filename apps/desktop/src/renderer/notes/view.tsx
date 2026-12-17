import type { AppView } from "../shell/view-registry";
import { NotesScreen } from "./NotesScreen";

export const view: AppView = {
  id: "notes",
  label: "筆記",
  section: "library",
  order: 30,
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
