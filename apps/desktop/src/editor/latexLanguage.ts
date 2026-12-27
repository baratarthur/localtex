import { HighlightStyle, StreamLanguage, syntaxHighlighting } from "@codemirror/language";
import { tags as t } from "@lezer/highlight";
import type { Extension } from "@codemirror/state";

interface TexState {
  inMath: boolean;
  braceDepth: number;
  bracketDepth: number;
  expectEnvName: boolean;
}

/**
 * Tokenizer LaTeX (.tex / .sty) baseado em StreamLanguage.
 * Mapeia comandos, comentários, argumentos ({...}/[...]), ambientes e matemática
 * para tokens estilizados via CSS custom properties (`--tok-*`).
 */
export const latexLanguage = StreamLanguage.define<TexState>({
  startState: () => ({
    inMath: false,
    braceDepth: 0,
    bracketDepth: 0,
    expectEnvName: false,
  }),

  token(stream, state) {
    // Comentário (% até o fim da linha)
    if (stream.peek() === "%") {
      stream.skipToEnd();
      return "comment";
    }

    // Delimitador de matemática ($ ou $$)
    if (stream.peek() === "$") {
      stream.next();
      if (stream.peek() === "$") stream.next();
      state.inMath = !state.inMath;
      return "number";
    }

    // Comando LaTeX (\section, \textbf, \begin, \\, etc.)
    if (stream.peek() === "\\") {
      stream.next();
      if (stream.match(/^[a-zA-Z@*]+/)) {
        const cmd = stream.current();
        if (cmd === "\\begin" || cmd === "\\end") {
          state.expectEnvName = true;
        }
        return "keyword";
      }
      // Comando de 1 caractere (\%, \$, \\, \{, etc.)
      stream.next();
      return "keyword";
    }

    // Chaves { } (argumentos obrigatórios)
    if (stream.peek() === "{") {
      stream.next();
      state.braceDepth += 1;
      return "bracket";
    }
    if (stream.peek() === "}") {
      stream.next();
      state.braceDepth = Math.max(0, state.braceDepth - 1);
      state.expectEnvName = false;
      return "bracket";
    }

    // Colchetes [ ] (argumentos opcionais)
    if (stream.peek() === "[") {
      stream.next();
      state.bracketDepth += 1;
      return "bracket";
    }
    if (stream.peek() === "]") {
      stream.next();
      state.bracketDepth = Math.max(0, state.bracketDepth - 1);
      return "bracket";
    }

    // Nome de ambiente logo após \begin{ ou \end{
    if (state.expectEnvName && state.braceDepth > 0) {
      stream.match(/^[^}]+/);
      return "typeName";
    }

    // Conteúdo dentro de matemática
    if (state.inMath) {
      stream.match(/^[^$\\{}[\]%]+/) || stream.next();
      return "number";
    }

    // Conteúdo dentro de argumentos { ... } ou [ ... ]
    if (state.braceDepth > 0 || state.bracketDepth > 0) {
      stream.match(/^[^\\{}[\]$%]+/) || stream.next();
      return "string";
    }

    // Texto normal
    stream.match(/^[^\\{}[\]$%]+/) || stream.next();
    return null;
  },
});

interface BibState {
  braceDepth: number;
  inQuotes: boolean;
}

/**
 * Tokenizer BibTeX (.bib) usando os mesmos tokens CSS (`--tok-*`).
 */
export const bibtexLanguage = StreamLanguage.define<BibState>({
  startState: () => ({
    braceDepth: 0,
    inQuotes: false,
  }),

  token(stream, state) {
    if (stream.peek() === "%") {
      stream.skipToEnd();
      return "comment";
    }

    if (stream.match(/^@[a-zA-Z]+/)) {
      return "keyword";
    }

    if (stream.peek() === "{") {
      stream.next();
      state.braceDepth += 1;
      return "bracket";
    }
    if (stream.peek() === "}") {
      stream.next();
      state.braceDepth = Math.max(0, state.braceDepth - 1);
      return "bracket";
    }

    if (stream.peek() === '"') {
      stream.next();
      state.inQuotes = !state.inQuotes;
      return "string";
    }

    if (state.inQuotes || state.braceDepth >= 2) {
      stream.match(/^[^{}"%]+/) || stream.next();
      return "string";
    }

    if (state.braceDepth === 1 && stream.match(/^[a-zA-Z_-]+(?=\s*=)/)) {
      return "typeName";
    }

    stream.next();
    return null;
  },
});

/**
 * Tema de destaque dirigido por CSS custom properties (`--tok-*`) definidas em `:root`.
 * Permite que a futura tela de Preferências altere qualquer cor dinamicamente.
 */
export const localtexHighlightStyle = HighlightStyle.define([
  { tag: t.keyword, color: "var(--tok-command)", fontWeight: "600" },
  { tag: t.comment, color: "var(--tok-comment)", fontStyle: "italic" },
  { tag: t.string, color: "var(--tok-argument)" },
  { tag: t.typeName, color: "var(--tok-environment)", fontWeight: "600" },
  { tag: t.number, color: "var(--tok-math)" },
  { tag: t.bracket, color: "var(--tok-bracket)", fontWeight: "600" },
]);

export function languageForFileKind(kind: "tex" | "bib" | "sty" | "text"): Extension[] {
  const base: Extension[] = [syntaxHighlighting(localtexHighlightStyle)];
  if (kind === "bib") {
    base.push(bibtexLanguage);
  } else if (kind === "tex" || kind === "sty") {
    base.push(latexLanguage);
  }
  return base;
}
