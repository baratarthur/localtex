export type AppLanguage = "pt-BR" | "en" | "es";
export type ThemeMode = "system" | "light" | "dark" | "eye-fatigue";

export interface Translations {
  filesTab: string;
  gitTab: string;
  newFileTitle: string;
  newFolderTitle: string;
  importImagesTitle: string;
  discard: string;
  discardTitle: string;
  saveTitle: string;
  compile: string;
  compiling: string;
  mcpCopied: string;
  mcpTitle: string;
  editor: string;
  modified: string;
  codeMode: string;
  blocksMode: string;
  expandAll: string;
  collapseAll: string;
  locateInPdf: string;
  pdfPreview: string;
  pdfPageBadge: (page: number) => string;
  logsBtn: string;
  copyLogsBtn: string;
  copyLogsCopied: string;
  downloadPdfTitle: string;
  noLogsYet: string;
  welcomeTitle: string;
  welcomeHint: string;
  noProjectOpen: string;
  compileHint: string;
  preferencesTitle: string;
  themeLabel: string;
  themeSystem: string;
  themeLight: string;
  themeDark: string;
  themeEyeFatigue: string;
  languageLabel: string;
  close: string;
  // GitPanel
  gitOpenOrClone: string;
  gitLoading: string;
  gitNoRepoTitle: string;
  gitNoRepoHint: string;
  gitInitMain: string;
  gitBranch: string;
  gitNewBranch: string;
  gitRefreshTitle: string;
  gitCancel: string;
  gitCreate: string;
  gitPull: string;
  gitPush: string;
  gitCommitPlaceholder: string;
  gitCommitBtn: (count: number) => string;
  gitStaged: string;
  gitUnstageAll: string;
  gitNoStaged: string;
  gitChanges: string;
  gitRevertAll: string;
  gitStageAll: string;
  gitCleanTree: string;
  gitCommitTree: string;
  gitNoCommits: string;
  gitUnsavedBranchWarning: string;
  // AboutDialog
  aboutTitle: string;
  aboutSubtitle: string;
  aboutShortcutsHeading: string;
  aboutIconsHeading: string;
  aboutShortcuts: Array<{ key: string; desc: string }>;
  aboutIcons: Array<{ icon: string; desc: string }>;
}

const PT_BR: Translations = {
  filesTab: "Arquivos",
  gitTab: "Git",
  newFileTitle: "Novo arquivo (.tex, .bib, .sty)",
  newFolderTitle: "Nova pasta",
  importImagesTitle: "Importar imagens",
  discard: "Descartar",
  discardTitle: "Descartar alterações não salvas",
  saveTitle: "Salvar (Ctrl+S)",
  compile: "Compilar",
  compiling: "Compilando...",
  mcpCopied: "MCP copiado!",
  mcpTitle: "Clique para copiar a URL do servidor MCP",
  editor: "Editor",
  modified: "modificado",
  codeMode: "Modo Código",
  blocksMode: "Modo Blocos",
  expandAll: "Expandir todos",
  collapseAll: "Retrair todos",
  locateInPdf: "Localizar no PDF",
  pdfPreview: "Preview PDF",
  pdfPageBadge: (page) => `Pág. ${page}`,
  logsBtn: "Logs",
  copyLogsBtn: "Copiar logs",
  copyLogsCopied: "Logs copiados!",
  downloadPdfTitle: "Baixar PDF",
  noLogsYet: "Nenhum log de compilação disponível ainda.",
  welcomeTitle: "Bem-vindo ao LocalTeX",
  welcomeHint: "Use o menu Arquivo → Abrir Pasta ou Clonar do GitHub para começar.",
  noProjectOpen: "Nenhum projeto aberto.",
  compileHint: "Clique em Compilar para gerar e visualizar o PDF.",
  preferencesTitle: "Preferências",
  themeLabel: "Tema",
  themeSystem: "Sistema (automático)",
  themeLight: "Claro",
  themeDark: "Escuro",
  themeEyeFatigue: "Eye Fatigue (Sépia)",
  languageLabel: "Idioma",
  close: "Fechar",
  gitOpenOrClone: "Abra ou clone um repositório para usar o Git.",
  gitLoading: "Carregando status Git...",
  gitNoRepoTitle: "Pasta sem repositório Git",
  gitNoRepoHint:
    "Esta pasta ainda não é um repositório Git. Inicialize na branch main ou use Arquivo → Clonar do GitHub.",
  gitInitMain: "Inicializar Git (main)",
  gitBranch: "Branch",
  gitNewBranch: "+ Branch",
  gitRefreshTitle: "Atualizar status Git",
  gitCancel: "Cancelar",
  gitCreate: "Criar",
  gitPull: "↓ Pull",
  gitPush: "↑ Push",
  gitCommitPlaceholder: "Mensagem do commit...",
  gitCommitBtn: (n) => `Commit (${n} em stage)`,
  gitStaged: "Em Stage",
  gitUnstageAll: "− Todos",
  gitNoStaged: "Nenhum arquivo em stage.",
  gitChanges: "Alterações",
  gitRevertAll: "↶ Todos",
  gitStageAll: "+ Todos",
  gitCleanTree: "Árvore de trabalho limpa.",
  gitCommitTree: "Árvore de Commits",
  gitNoCommits: "Nenhum commit ainda.",
  gitUnsavedBranchWarning:
    "Você tem alterações não salvas no editor. Salve ou descarte antes de trocar de branch.",
  aboutTitle: "Sobre o LocalTeX",
  aboutSubtitle: "Editor LaTeX desktop com compilação local, Git e servidor MCP embutido.",
  aboutShortcutsHeading: "Atalhos e recursos escondidos",
  aboutIconsHeading: "Guia de ícones",
  aboutShortcuts: [
    { key: "Ctrl + S", desc: "Salva o arquivo atual e compila o PDF automaticamente." },
    { key: "Ctrl + F", desc: "Busca texto dentro do editor ativo." },
    { key: "Ctrl + ,", desc: "Abre as Preferências (tema e idioma)." },
    {
      key: "Drag & Drop (arquivos)",
      desc: "Arraste arquivos (.tex, .bib, .sty, imagens) ou pastas inteiras para dentro da janela para importar.",
    },
    {
      key: "Drag & Drop (blocos ⋮⋮)",
      desc: "No Modo Blocos, segure a alça ⋮⋮ no cabeçalho do parágrafo para reordenar seções e parágrafos.",
    },
    {
      key: "Pill MCP (topo)",
      desc: "Clique na URL http://localhost:43120/mcp para copiar e conectar agentes de IA.",
    },
  ],
  aboutIcons: [
    { icon: "💾 (Disquete)", desc: "Salva as alterações do arquivo aberto." },
    { icon: "📄+ / 📁+ / 🖼️", desc: "Cria arquivo, cria pasta ou importa imagens na pasta selecionada." },
    { icon: ">_ / ▭▭", desc: "Alterna o editor entre Modo Código e Modo Blocos." },
    { icon: "≡", desc: "Alterna o painel direito entre o Preview PDF e os Logs de compilação." },
    { icon: "↓ (Download)", desc: "Baixa o PDF compilado." },
    { icon: "+ / − / ↶ / ↻", desc: "Na aba Git: stage, unstage, reverter alterações (checkout) e atualizar status." },
  ],
};

const EN: Translations = {
  filesTab: "Files",
  gitTab: "Git",
  newFileTitle: "New file (.tex, .bib, .sty)",
  newFolderTitle: "New folder",
  importImagesTitle: "Import images",
  discard: "Discard",
  discardTitle: "Discard unsaved changes",
  saveTitle: "Save (Ctrl+S)",
  compile: "Compile",
  compiling: "Compiling...",
  mcpCopied: "MCP copied!",
  mcpTitle: "Click to copy the MCP server URL",
  editor: "Editor",
  modified: "modified",
  codeMode: "Code Mode",
  blocksMode: "Blocks Mode",
  expandAll: "Expand all",
  collapseAll: "Collapse all",
  locateInPdf: "Locate in PDF",
  pdfPreview: "PDF Preview",
  pdfPageBadge: (page) => `Page ${page}`,
  logsBtn: "Logs",
  copyLogsBtn: "Copy logs",
  copyLogsCopied: "Logs copied!",
  downloadPdfTitle: "Download PDF",
  noLogsYet: "No compilation logs available yet.",
  welcomeTitle: "Welcome to LocalTeX",
  welcomeHint: "Use File → Open Folder or Clone from GitHub to get started.",
  noProjectOpen: "No project open.",
  compileHint: "Click Compile to build and preview the PDF.",
  preferencesTitle: "Preferences",
  themeLabel: "Theme",
  themeSystem: "System (auto)",
  themeLight: "Light",
  themeDark: "Dark",
  themeEyeFatigue: "Eye Fatigue (Sepia)",
  languageLabel: "Language",
  close: "Close",
  gitOpenOrClone: "Open or clone a repository to use Git.",
  gitLoading: "Loading Git status...",
  gitNoRepoTitle: "Folder is not a Git repository",
  gitNoRepoHint:
    "This folder is not a Git repository yet. Initialize on branch main or use File → Clone from GitHub.",
  gitInitMain: "Initialize Git (main)",
  gitBranch: "Branch",
  gitNewBranch: "+ Branch",
  gitRefreshTitle: "Refresh Git status",
  gitCancel: "Cancel",
  gitCreate: "Create",
  gitPull: "↓ Pull",
  gitPush: "↑ Push",
  gitCommitPlaceholder: "Commit message...",
  gitCommitBtn: (n) => `Commit (${n} staged)`,
  gitStaged: "Staged",
  gitUnstageAll: "− All",
  gitNoStaged: "No staged files.",
  gitChanges: "Changes",
  gitRevertAll: "↶ All",
  gitStageAll: "+ All",
  gitCleanTree: "Working tree clean.",
  gitCommitTree: "Commit Tree",
  gitNoCommits: "No commits yet.",
  gitUnsavedBranchWarning:
    "You have unsaved changes in the editor. Save or discard them before switching branches.",
  aboutTitle: "About LocalTeX",
  aboutSubtitle: "Desktop LaTeX editor with local compilation, Git, and an embedded MCP server.",
  aboutShortcutsHeading: "Shortcuts & hidden features",
  aboutIconsHeading: "Icon guide",
  aboutShortcuts: [
    { key: "Ctrl + S", desc: "Saves the current file and automatically compiles the PDF." },
    { key: "Ctrl + F", desc: "Searches text inside the active editor." },
    { key: "Ctrl + ,", desc: "Opens Preferences (theme and language)." },
    {
      key: "Drag & Drop (files)",
      desc: "Drag files (.tex, .bib, .sty, images) or entire folders into the window to import them.",
    },
    {
      key: "Drag & Drop (blocks ⋮⋮)",
      desc: "In Blocks Mode, grab the ⋮⋮ handle on a block header to reorder paragraphs and sections.",
    },
    {
      key: "MCP Pill (top bar)",
      desc: "Click http://localhost:43120/mcp to copy the endpoint for AI agents.",
    },
  ],
  aboutIcons: [
    { icon: "💾 (Floppy)", desc: "Saves changes in the open file." },
    { icon: "📄+ / 📁+ / 🖼️", desc: "Creates a file, creates a folder, or imports images into the selected folder." },
    { icon: ">_ / ▭▭", desc: "Switches the editor between Code Mode and Blocks Mode." },
    { icon: "≡", desc: "Toggles the right pane between PDF Preview and compilation Logs." },
    { icon: "↓ (Download)", desc: "Downloads the compiled PDF." },
    { icon: "+ / − / ↶ / ↻", desc: "In the Git tab: stage, unstage, revert changes (checkout), and refresh status." },
  ],
};

const ES: Translations = {
  filesTab: "Archivos",
  gitTab: "Git",
  newFileTitle: "Nuevo archivo (.tex, .bib, .sty)",
  newFolderTitle: "Nueva carpeta",
  importImagesTitle: "Importar imágenes",
  discard: "Descartar",
  discardTitle: "Descartar cambios no guardados",
  saveTitle: "Guardar (Ctrl+S)",
  compile: "Compilar",
  compiling: "Compilando...",
  mcpCopied: "¡MCP copiado!",
  mcpTitle: "Haz clic para copiar la URL del servidor MCP",
  editor: "Editor",
  modified: "modificado",
  codeMode: "Modo Código",
  blocksMode: "Modo Bloques",
  expandAll: "Expandir todo",
  collapseAll: "Contraer todo",
  locateInPdf: "Ubicar en PDF",
  pdfPreview: "Vista previa PDF",
  pdfPageBadge: (page) => `Pág. ${page}`,
  logsBtn: "Logs",
  copyLogsBtn: "Copiar logs",
  copyLogsCopied: "¡Logs copiados!",
  downloadPdfTitle: "Descargar PDF",
  noLogsYet: "Aún no hay logs de compilación disponibles.",
  welcomeTitle: "Bienvenido a LocalTeX",
  welcomeHint: "Usa Archivo → Abrir Carpeta o Clonar desde GitHub para empezar.",
  noProjectOpen: "Ningún proyecto abierto.",
  compileHint: "Haz clic en Compilar para generar y ver el PDF.",
  preferencesTitle: "Preferencias",
  themeLabel: "Tema",
  themeSystem: "Sistema (automático)",
  themeLight: "Claro",
  themeDark: "Oscuro",
  themeEyeFatigue: "Eye Fatigue (Sepia)",
  languageLabel: "Idioma",
  close: "Cerrar",
  gitOpenOrClone: "Abre o clona un repositorio para usar Git.",
  gitLoading: "Cargando estado de Git...",
  gitNoRepoTitle: "Carpeta sin repositorio Git",
  gitNoRepoHint:
    "Esta carpeta aún no es un repositorio Git. Inicialízala en la rama main o usa Archivo → Clonar desde GitHub.",
  gitInitMain: "Inicializar Git (main)",
  gitBranch: "Rama",
  gitNewBranch: "+ Rama",
  gitRefreshTitle: "Actualizar estado de Git",
  gitCancel: "Cancelar",
  gitCreate: "Crear",
  gitPull: "↓ Pull",
  gitPush: "↑ Push",
  gitCommitPlaceholder: "Mensaje del commit...",
  gitCommitBtn: (n) => `Commit (${n} en stage)`,
  gitStaged: "En Stage",
  gitUnstageAll: "− Todos",
  gitNoStaged: "Ningún archivo en stage.",
  gitChanges: "Cambios",
  gitRevertAll: "↶ Todos",
  gitStageAll: "+ Todos",
  gitCleanTree: "Árbol de trabajo limpio.",
  gitCommitTree: "Árbol de Commits",
  gitNoCommits: "Aún no hay commits.",
  gitUnsavedBranchWarning:
    "Tienes cambios sin guardar en el editor. Guárdalos o descártalos antes de cambiar de rama.",
  aboutTitle: "Acerca de LocalTeX",
  aboutSubtitle: "Editor LaTeX de escritorio con compilación local, Git y servidor MCP integrado.",
  aboutShortcutsHeading: "Atajos y funciones ocultas",
  aboutIconsHeading: "Guía de íconos",
  aboutShortcuts: [
    { key: "Ctrl + S", desc: "Guarda el archivo actual y compila el PDF automáticamente." },
    { key: "Ctrl + F", desc: "Busca texto dentro del editor activo." },
    { key: "Ctrl + ,", desc: "Abre Preferencias (tema e idioma)." },
    {
      key: "Drag & Drop (archivos)",
      desc: "Arrastra archivos (.tex, .bib, .sty, imágenes) o carpetas enteras a la ventana para importar.",
    },
    {
      key: "Drag & Drop (bloques ⋮⋮)",
      desc: "En Modo Bloques, mantén pulsado el asa ⋮⋮ para reordenar párrafos y secciones.",
    },
    {
      key: "Botón MCP (barra superior)",
      desc: "Haz clic en http://localhost:43120/mcp para copiar la URL y conectar agentes de IA.",
    },
  ],
  aboutIcons: [
    { icon: "💾 (Disquete)", desc: "Guarda los cambios del archivo abierto." },
    { icon: "📄+ / 📁+ / 🖼️", desc: "Crea archivo, crea carpeta o importa imágenes en la carpeta seleccionada." },
    { icon: ">_ / ▭▭", desc: "Cambia el editor entre Modo Código y Modo Bloques." },
    { icon: "≡", desc: "Alterna el panel derecho entre la Vista previa PDF y los Logs de compilación." },
    { icon: "↓ (Descargar)", desc: "Descarga el PDF compilado." },
    { icon: "+ / − / ↶ / ↻", desc: "En la pestaña Git: stage, unstage, revertir cambios (checkout) y actualizar." },
  ],
};

export function getTranslations(language: AppLanguage): Translations {
  if (language === "en") return EN;
  if (language === "es") return ES;
  return PT_BR;
}
