import { useEffect, useRef } from "react";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { bracketMatching } from "@codemirror/language";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, lineNumbers } from "@codemirror/view";
import { languageForFileKind } from "../editor/latexLanguage";

interface CodeMirrorEditorProps {
  value: string;
  fileKind: "tex" | "bib" | "sty" | "text";
  readOnly?: boolean;
  autoHeight?: boolean;
  showLineNumbers?: boolean;
  onChange: (nextValue: string) => void;
  onCursorLineChange?: (line: number) => void;
}

export function CodeMirrorEditor({
  value,
  fileKind,
  readOnly = false,
  autoHeight = false,
  showLineNumbers = false,
  onChange,
  onCursorLineChange,
}: CodeMirrorEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onCursorLineRef = useRef(onCursorLineChange);
  const readOnlyCompRef = useRef(new Compartment());
  const langCompRef = useRef(new Compartment());

  onChangeRef.current = onChange;
  onCursorLineRef.current = onCursorLineChange;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const extensions = [
      history(),
      bracketMatching(),
      EditorView.lineWrapping,
      keymap.of([...defaultKeymap, ...historyKeymap]),
      readOnlyCompRef.current.of([
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
      ]),
      langCompRef.current.of(languageForFileKind(fileKind)),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          onChangeRef.current(update.state.doc.toString());
        }
        if (update.selectionSet || update.docChanged) {
          const line = update.state.doc.lineAt(update.state.selection.main.head).number;
          onCursorLineRef.current?.(line);
        }
      }),
    ];

    if (showLineNumbers) {
      extensions.push(lineNumbers());
    }

    const state = EditorState.create({
      doc: value,
      extensions,
    });

    const view = new EditorView({
      state,
      parent: host,
    });
    viewRef.current = view;

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Monta o editor uma vez por instância; atualizações de value/readOnly/fileKind são aplicadas via Compartments abaixo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showLineNumbers]);

  // Sincroniza valor externo sem perder o cursor durante digitação local
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  // Atualiza readOnly dinamicamente (ex.: quando um agente MCP trava/destrava o bloco)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: readOnlyCompRef.current.reconfigure([
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
      ]),
    });
  }, [readOnly]);

  // Atualiza linguagem se o tipo de arquivo mudar
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: langCompRef.current.reconfigure(languageForFileKind(fileKind)),
    });
  }, [fileKind]);

  return (
    <div
      ref={hostRef}
      className={`cm-host ${autoHeight ? "cm-host-auto" : "cm-host-full scroller"}`}
    />
  );
}
