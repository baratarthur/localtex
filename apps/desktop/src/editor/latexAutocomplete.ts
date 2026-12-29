import {
  autocompletion,
  snippetCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete";

const LATEX_COMMANDS: Completion[] = [
  snippetCompletion("\\section{${Title}}", {
    label: "\\section",
    type: "keyword",
    detail: "Seção",
  }),
  snippetCompletion("\\subsection{${Title}}", {
    label: "\\subsection",
    type: "keyword",
    detail: "Subseção",
  }),
  snippetCompletion("\\subsubsection{${Title}}", {
    label: "\\subsubsection",
    type: "keyword",
    detail: "Subsubseção",
  }),
  snippetCompletion("\\paragraph{${Title}}", {
    label: "\\paragraph",
    type: "keyword",
    detail: "Parágrafo nomeado",
  }),
  snippetCompletion("\\textbf{${text}}", {
    label: "\\textbf",
    type: "function",
    detail: "Negrito",
  }),
  snippetCompletion("\\textit{${text}}", {
    label: "\\textit",
    type: "function",
    detail: "Itálico",
  }),
  snippetCompletion("\\emph{${text}}", {
    label: "\\emph",
    type: "function",
    detail: "Ênfase",
  }),
  snippetCompletion("\\texttt{${code}}", {
    label: "\\texttt",
    type: "function",
    detail: "Monoespaçado",
  }),
  snippetCompletion("\\underline{${text}}", {
    label: "\\underline",
    type: "function",
    detail: "Sublinhado",
  }),
  snippetCompletion("\\footnote{${note}}", {
    label: "\\footnote",
    type: "function",
    detail: "Nota de rodapé",
  }),
  snippetCompletion("\\cite{${key}}", {
    label: "\\cite",
    type: "function",
    detail: "Citação",
  }),
  snippetCompletion("\\citep{${key}}", {
    label: "\\citep",
    type: "function",
    detail: "Citação entre parênteses",
  }),
  snippetCompletion("\\citet{${key}}", {
    label: "\\citet",
    type: "function",
    detail: "Citação textual",
  }),
  snippetCompletion("\\ref{${label}}", {
    label: "\\ref",
    type: "function",
    detail: "Referência cruzada",
  }),
  snippetCompletion("\\eqref{${label}}", {
    label: "\\eqref",
    type: "function",
    detail: "Referência a equação",
  }),
  snippetCompletion("\\label{${name}}", {
    label: "\\label",
    type: "function",
    detail: "Rótulo",
  }),
  snippetCompletion("\\includegraphics[width=${0.8}\\linewidth]{${path}}", {
    label: "\\includegraphics",
    type: "function",
    detail: "Inserir imagem",
  }),
  snippetCompletion("\\caption{${Caption}}", {
    label: "\\caption",
    type: "function",
    detail: "Legenda",
  }),
  snippetCompletion("\\input{${file}}", {
    label: "\\input",
    type: "keyword",
    detail: "Incluir arquivo .tex",
  }),
  snippetCompletion("\\usepackage{${package}}", {
    label: "\\usepackage",
    type: "keyword",
    detail: "Importar pacote",
  }),
  snippetCompletion("\\frac{${num}}{${den}}", {
    label: "\\frac",
    type: "function",
    detail: "Fração",
  }),
  snippetCompletion("\\sqrt{${x}}", {
    label: "\\sqrt",
    type: "function",
    detail: "Raiz quadrada",
  }),
  snippetCompletion("\\sum_{${i=1}}^{${n}}", {
    label: "\\sum",
    type: "function",
    detail: "Somatório",
  }),
  snippetCompletion("\\int_{${a}}^{${b}}", {
    label: "\\int",
    type: "function",
    detail: "Integral",
  }),
  snippetCompletion("\\item ${text}", {
    label: "\\item",
    type: "keyword",
    detail: "Item de lista",
  }),
  snippetCompletion("\\begin{itemize}\n  \\item ${Item}\n\\end{itemize}", {
    label: "\\begin{itemize}",
    type: "class",
    detail: "Lista com marcadores",
  }),
  snippetCompletion("\\begin{enumerate}\n  \\item ${Item}\n\\end{enumerate}", {
    label: "\\begin{enumerate}",
    type: "class",
    detail: "Lista numerada",
  }),
  snippetCompletion("\\begin{equation}\n  ${}\n  \\label{eq:${name}}\n\\end{equation}", {
    label: "\\begin{equation}",
    type: "class",
    detail: "Equação numerada",
  }),
  snippetCompletion("\\begin{align}\n  ${}\n\\end{align}", {
    label: "\\begin{align}",
    type: "class",
    detail: "Equações alinhadas",
  }),
  snippetCompletion(
    "\\begin{figure}[htbp]\n  \\centering\n  \\includegraphics[width=0.8\\linewidth]{${path}}\n  \\caption{${Caption}}\n  \\label{fig:${name}}\n\\end{figure}",
    {
      label: "\\begin{figure}",
      type: "class",
      detail: "Ambiente de figura",
    }
  ),
  snippetCompletion(
    "\\begin{table}[htbp]\n  \\centering\n  \\caption{${Caption}}\n  \\label{tab:${name}}\n  \\begin{tabular}{lc}\n    \\hline\n    ${Col 1} & ${Col 2} \\\\\n    \\hline\n  \\end{tabular}\n\\end{table}",
    {
      label: "\\begin{table}",
      type: "class",
      detail: "Ambiente de tabela",
    }
  ),
  snippetCompletion("\\begin{abstract}\n  ${}\n\\end{abstract}", {
    label: "\\begin{abstract}",
    type: "class",
    detail: "Resumo",
  }),
  snippetCompletion("\\begin{${env}}\n  ${}\n\\end{${env}}", {
    label: "\\begin",
    type: "class",
    detail: "Novo ambiente",
  }),
];

function extractLabels(docText: string): string[] {
  const found = new Set<string>();
  const re = /\\label\{([^}\s]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(docText)) !== null) {
    if (match[1]) found.add(match[1]);
  }
  return Array.from(found);
}

export function createLatexAutocomplete(getExtraLabels?: () => string[]) {
  const source = (context: CompletionContext): CompletionResult | null => {
    // 1. Sugestões dentro de \ref{...} / \eqref{...}
    const refMatch = context.matchBefore(/\\(?:eq)?ref\{[^}\s]*/);
    if (refMatch) {
      const braceIdx = refMatch.text.indexOf("{");
      const from = refMatch.from + braceIdx + 1;
      const docLabels = extractLabels(context.state.doc.toString());
      const extra = getExtraLabels ? getExtraLabels() : [];
      const allLabels = Array.from(new Set([...docLabels, ...extra]));
      if (allLabels.length === 0) return null;
      return {
        from,
        options: allLabels.map((lbl) => ({
          label: lbl,
          type: "variable",
          detail: "label",
        })),
      };
    }

    // 2. Comandos e ambientes iniciados por \
    const cmdMatch = context.matchBefore(/\\[a-zA-Z{]*$/);
    if (!cmdMatch) return null;
    if (cmdMatch.from === cmdMatch.to && !context.explicit) return null;

    return {
      from: cmdMatch.from,
      options: LATEX_COMMANDS,
      validFor: /^\\[a-zA-Z{]*$/,
    };
  };

  return autocompletion({
    override: [source],
    activateOnTyping: true,
    maxRenderedOptions: 14,
  });
}
