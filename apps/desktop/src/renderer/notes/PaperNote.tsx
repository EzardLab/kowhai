import { getPaper, paperNote } from "@kowhai/core";
import { Collaboration } from "@tiptap/extension-collaboration";
import { EditorContent, ReactNodeViewRenderer, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useLibraryDoc } from "../hooks/use-library-doc";
import { readerJumps } from "../reader/reader-jump";
import { AnnotationQuote } from "./annotation-quote";
import { ClaimQuote } from "./claim-quote";
import { NoteToolbar } from "./NoteToolbar";
import "./notes.css";
import { ClaimQuoteView, QuoteJumpContext, QuoteView, type QuoteJump } from "./quote-view";

const QuoteWithJump = AnnotationQuote.extend({
  addNodeView() {
    return ReactNodeViewRenderer(QuoteView);
  },
});

const ClaimQuoteWithJump = ClaimQuote.extend({
  addNodeView() {
    return ReactNodeViewRenderer(ClaimQuoteView);
  },
});

type NoteFragment = NonNullable<ReturnType<typeof paperNote>>;

interface NoteEditorProps {
  readonly fragment: NoteFragment;
  readonly hint: string;
  readonly onJump: QuoteJump;
  readonly onEditor: ((editor: Editor) => void) | undefined;
}

function NoteEditor({ fragment, hint, onJump, onEditor }: NoteEditorProps) {
  const editor = useEditor(
    {
      extensions: [StarterKit.configure({ undoRedo: false, link: false }), QuoteWithJump, ClaimQuoteWithJump, Collaboration.configure({ fragment })],
      editorProps: {
        attributes: { class: "note-editor-body text-body", "data-testid": "note-editor", "aria-label": "筆記內容" },
      },
      onCreate: ({ editor: created }) => {
        onEditor?.(created);
      },
    },
    [fragment],
  );
  const empty = useEditorState({ editor, selector: ({ editor: current }) => current.isEmpty });
  return (
    <>
      <NoteToolbar editor={editor} />
      <div className="note-editor">
        <QuoteJumpContext.Provider value={onJump}>
          <EditorContent editor={editor} />
        </QuoteJumpContext.Provider>
        {empty ? (
          <p className="note-hint" data-testid="note-hint">
            {hint}
          </p>
        ) : null}
      </div>
    </>
  );
}

export interface PaperNoteProps {
  readonly paperId: string;
  readonly hint: string;
  readonly onShowReader?: () => void;
  readonly onEditor?: (editor: Editor) => void;
}

export function PaperNote({ paperId, hint, onShowReader, onEditor }: PaperNoteProps) {
  const { library, error, generation } = useLibraryDoc();
  const paper = library === null ? undefined : getPaper(library, paperId);
  const fragment = library === null ? undefined : paperNote(library, paperId);
  return (
    <>
      {error === null ? null : (
        <p className="notes-error" role="alert" data-testid="notes-error">
          {error}
        </p>
      )}
      {paper === undefined || fragment === undefined ? (
        <p className="notes-loading">正在載入筆記⋯</p>
      ) : (
        <NoteEditor
          key={generation}
          fragment={fragment}
          hint={hint}
          onEditor={onEditor}
          onJump={(target) => {
            onShowReader?.();
            readerJumps.request({
              paperId,
              paperTitle: paper.csl.title,
              page: target.page,
              ...(target.annotationId === undefined ? {} : { annotationId: target.annotationId }),
            });
          }}
        />
      )}
    </>
  );
}
