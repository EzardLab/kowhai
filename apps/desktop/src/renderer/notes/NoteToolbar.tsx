import { useEditorState, type Editor } from "@tiptap/react";
import { IconButton, type IconName } from "../ui";

export function NoteToolbar({ editor }: { readonly editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      heading: current.isActive("heading", { level: 2 }),
      bullets: current.isActive("bulletList"),
    }),
  });
  const tools: readonly { readonly id: string; readonly label: string; readonly icon: IconName; readonly on: boolean; readonly run: () => boolean }[] = [
    { id: "bold", label: "粗體", icon: "bold", on: state.bold, run: () => editor.chain().focus().toggleBold().run() },
    { id: "italic", label: "斜體", icon: "italic", on: state.italic, run: () => editor.chain().focus().toggleItalic().run() },
    { id: "heading", label: "標題", icon: "heading", on: state.heading, run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
    { id: "bullets", label: "清單", icon: "bullets", on: state.bullets, run: () => editor.chain().focus().toggleBulletList().run() },
  ];
  return (
    <div className="note-toolbar" role="toolbar" aria-label="筆記格式">
      {tools.map((tool) => (
        <IconButton
          key={tool.id}
          icon={tool.icon}
          label={tool.label}
          aria-pressed={tool.on}
          data-testid={`note-tool-${tool.id}`}
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          onClick={() => {
            tool.run();
          }}
        />
      ))}
    </div>
  );
}
