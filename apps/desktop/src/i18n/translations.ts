export type AppLanguage = "pt-BR" | "en" | "es";
export type ThemeMode = "system" | "light" | "dark" | "eye-fatigue";

export interface Translations {
  filesTab: string;
  gitTab: string;
  historyTab: string;
  historyEmpty: string;
  historyLoading: string;
  historyFilterAll: string;
  historyFilterUser: string;
  historyFilterAi: string;
  historyOnlyActiveFile: string;
  historyAuthorYou: string;
  historyRefreshTitle: string;
  historyTruncatedHint: string;
  historyOpenFileTitle: string;
  newFileTitle: string;
  newFolderTitle: string;
  importImagesTitle: string;
  refreshFilesTitle: string;
  externalChangeBanner: string;
  reloadFromDiskBtn: string;
  keepLocalDraftBtn: string;
  aiBadgeLabel: string;
  aiEditingFileTooltip: (owners: string, blockCount: number, isWholeFile: boolean) => string;
  aiEditingCodeLockTitle: string;
  aiEditingCodeLockOwners: (owners: string) => string;
  aiEditingCodeLockHint: string;
  switchToBlocksModeBtn: string;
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
  splitBlockBtn: string;
  locateInPdf: string;
  focusModeBtn: string;
  exitFocusModeBtn: string;
  autoCompileBtn: string;
  pdfPreview: string;
  pdfPageBadge: (page: number) => string;
  pdfPageOf: (current: number, total: number) => string;
  zoomInTitle: string;
  zoomOutTitle: string;
  zoomResetTitle: string;
  fitWidthTitle: string;
  compileErrorTitle: string;
  compileErrorSubtitle: string;
  pdfRenderError: string;
  logsBtn: string;
  copyLogsBtn: string;
  copyLogsCopied: string;
  downloadPdfTitle: string;
  noLogsYet: string;
  welcomeTitle: string;
  welcomeHint: string;
  welcomeSubtitle: string;
  newProjectBtn: string;
  openFolderBtn: string;
  cloneRepoBtn: string;
  welcomeShortcutsTitle: string;
  welcomeTips: Array<{ title: string; desc: string }>;
  newProjectTitle: string;
  projectNameLabel: string;
  projectNamePlaceholder: string;
  parentFolderLabel: string;
  chooseFolderBtn: string;
  templateLabel: string;
  templateBlank: string;
  templateIeee: string;
  templateAcm: string;
  templateSbc: string;
  templateFromFile: string;
  templateFileLabel: string;
  chooseTemplateFileBtn: string;
  createProjectBtn: string;
  creatingProjectBtn: string;
  cancelBtn: string;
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
  gitConnectRemoteTitle: string;
  gitConnectRemoteHint: string;
  gitRemoteUrlPlaceholder: string;
  gitConnectBtn: string;
  gitIdentityTitle: string;
  gitUserNamePlaceholder: string;
  gitUserEmailPlaceholder: string;
  gitSaveIdentityBtn: string;
  gitIdentitySaved: string;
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
  historyTab: "Histórico",
  historyEmpty: "Nenhuma mudança registrada ainda. Salve um arquivo ou edite via MCP.",
  historyLoading: "Carregando histórico...",
  historyFilterAll: "Todos",
  historyFilterUser: "Você",
  historyFilterAi: "IA",
  historyOnlyActiveFile: "Só arquivo aberto",
  historyAuthorYou: "Você",
  historyRefreshTitle: "Atualizar histórico",
  historyTruncatedHint: "Diff truncado no limite de 30 linhas.",
  historyOpenFileTitle: "Abrir arquivo",
  newFileTitle: "Novo arquivo (.tex, .bib, .sty)",
  newFolderTitle: "Nova pasta",
  importImagesTitle: "Importar imagens",
  refreshFilesTitle: "Atualizar arquivos (F5)",
  externalChangeBanner: "Este arquivo foi alterado no disco fora do editor.",
  reloadFromDiskBtn: "Recarregar",
  keepLocalDraftBtn: "Ignorar",
  aiBadgeLabel: "IA",
  aiEditingFileTooltip: (owners, blockCount, isWholeFile) =>
    isWholeFile
      ? `${owners} está editando o arquivo inteiro`
      : `${owners} está editando ${blockCount} ${blockCount === 1 ? "bloco" : "blocos"} neste arquivo`,
  aiEditingCodeLockTitle: "IA editando este arquivo",
  aiEditingCodeLockOwners: (owners) => `Agente ativo: ${owners}`,
  aiEditingCodeLockHint:
    "O Modo Código fica temporariamente bloqueado enquanto a IA altera este arquivo para evitar sobrescritas. Use o Modo Blocos para editar outros trechos em paralelo.",
  switchToBlocksModeBtn: "Ir para Modo Blocos",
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
  splitBlockBtn: "Dividir em parágrafos",
  locateInPdf: "Localizar no PDF",
  focusModeBtn: "Modo Foco (F11)",
  exitFocusModeBtn: "Sair do Foco (F11 / Esc)",
  autoCompileBtn: "Auto-compilar (2s)",
  pdfPreview: "Preview PDF",
  pdfPageBadge: (page) => `Pág. ${page}`,
  pdfPageOf: (current, total) => `Pág. ${current} / ${total}`,
  zoomInTitle: "Aumentar zoom",
  zoomOutTitle: "Diminuir zoom",
  zoomResetTitle: "Resetar zoom (100%)",
  fitWidthTitle: "Ajustar à largura",
  compileErrorTitle: "Falha na compilação",
  compileErrorSubtitle: "O PDF foi ocultado porque ocorreram erros. Corrija os itens abaixo e compile novamente.",
  pdfRenderError: "Não foi possível renderizar o arquivo PDF.",
  logsBtn: "Logs",
  copyLogsBtn: "Copiar logs",
  copyLogsCopied: "Logs copiados!",
  downloadPdfTitle: "Baixar PDF",
  noLogsYet: "Nenhum log de compilação disponível ainda.",
  welcomeTitle: "Bem-vindo ao LocalTeX",
  welcomeHint: "Use o menu Arquivo → Abrir Pasta ou Clonar do GitHub para começar.",
  welcomeSubtitle: "Editor LaTeX local com Tectonic e Biber embutidos, Git integrado e servidor MCP para agentes de IA.",
  newProjectBtn: "Novo Projeto",
  openFolderBtn: "Abrir Pasta",
  cloneRepoBtn: "Clonar do GitHub",
  welcomeShortcutsTitle: "O que você pode fazer aqui",
  welcomeTips: [
    { title: "Ctrl + S", desc: "Salva o arquivo atual e compila o PDF automaticamente." },
    { title: "Modo Foco (F11)", desc: "Tela cheia, recolhe a barra lateral com animação e ativa auto-compilação com debounce." },
    { title: "Blocos & Autocomplete (\\)", desc: "Divida parágrafos com linha em branco e digite \\ para completar comandos LaTeX." },
    { title: "Localizar no PDF & MCP", desc: "Use ⌖ nos blocos para ir à página no PDF ou conecte agentes de IA em localhost:43120." },
  ],
  newProjectTitle: "Criar Novo Projeto LaTeX",
  projectNameLabel: "Nome do projeto (pasta)",
  projectNamePlaceholder: "ex.: meu-artigo-2026",
  parentFolderLabel: "Pasta onde criar",
  chooseFolderBtn: "Escolher pasta...",
  templateLabel: "Modelo (Template)",
  templateBlank: "Em branco (Artigo simples)",
  templateIeee: "Conferência IEEE (IEEEtran)",
  templateAcm: "Conferência ACM (acmart / sigconf)",
  templateSbc: "Conferência SBC (sbc-template offline)",
  templateFromFile: "A partir de arquivo (.tex ou .zip)",
  templateFileLabel: "Arquivo de modelo (.tex ou .zip)",
  chooseTemplateFileBtn: "Escolher arquivo...",
  createProjectBtn: "Criar Projeto",
  creatingProjectBtn: "Criando...",
  cancelBtn: "Cancelar",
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
    "Esta pasta ainda não é um repositório Git. Inicialize na branch main ou conecte diretamente a um repositório remoto.",
  gitInitMain: "Inicializar Git (main)",
  gitConnectRemoteTitle: "Conectar a um repositório remoto",
  gitConnectRemoteHint: "Cole a URL do repositório (ideal para repos recém-criados no GitHub):",
  gitRemoteUrlPlaceholder: "https://github.com/usuario/repo.git",
  gitConnectBtn: "Conectar",
  gitIdentityTitle: "Identidade Git deste projeto",
  gitUserNamePlaceholder: "Seu nome (user.name)",
  gitUserEmailPlaceholder: "seu@email.com (user.email)",
  gitSaveIdentityBtn: "Salvar identidade",
  gitIdentitySaved: "Identidade Git local salva!",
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
    { key: "F11", desc: "Ativa/desativa o Modo Foco (tela cheia, barra lateral recolhida e toggle de auto-compilação com debounce)." },
    { key: "Ctrl + Z / Ctrl + Y", desc: "Desfaz e refaz edições de texto e reorganização de blocos." },
    { key: "\\ (Autocomplete)", desc: "Digite \\ em arquivos .tex para completar comandos, ambientes e \\ref{}." },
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
  historyTab: "History",
  historyEmpty: "No changes recorded yet. Save a file or edit via MCP.",
  historyLoading: "Loading history...",
  historyFilterAll: "All",
  historyFilterUser: "You",
  historyFilterAi: "AI",
  historyOnlyActiveFile: "Active file only",
  historyAuthorYou: "You",
  historyRefreshTitle: "Refresh history",
  historyTruncatedHint: "Diff truncated at the 30-line limit.",
  historyOpenFileTitle: "Open file",
  newFileTitle: "New file (.tex, .bib, .sty)",
  newFolderTitle: "New folder",
  importImagesTitle: "Import images",
  refreshFilesTitle: "Refresh files (F5)",
  externalChangeBanner: "This file was modified on disk outside the editor.",
  reloadFromDiskBtn: "Reload",
  keepLocalDraftBtn: "Ignore",
  aiBadgeLabel: "AI",
  aiEditingFileTooltip: (owners, blockCount, isWholeFile) =>
    isWholeFile
      ? `${owners} is editing the whole file`
      : `${owners} is editing ${blockCount} ${blockCount === 1 ? "block" : "blocks"} in this file`,
  aiEditingCodeLockTitle: "AI is editing this file",
  aiEditingCodeLockOwners: (owners) => `Active agent: ${owners}`,
  aiEditingCodeLockHint:
    "Code Mode is temporarily locked while the AI edits this file to prevent overwrites. Switch to Blocks Mode to edit other sections in parallel.",
  switchToBlocksModeBtn: "Switch to Blocks Mode",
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
  splitBlockBtn: "Split into paragraphs",
  locateInPdf: "Locate in PDF",
  focusModeBtn: "Focus Mode (F11)",
  exitFocusModeBtn: "Exit Focus (F11 / Esc)",
  autoCompileBtn: "Auto-compile (2s)",
  pdfPreview: "PDF Preview",
  pdfPageBadge: (page) => `Page ${page}`,
  pdfPageOf: (current, total) => `Page ${current} / ${total}`,
  zoomInTitle: "Zoom in",
  zoomOutTitle: "Zoom out",
  zoomResetTitle: "Reset zoom (100%)",
  fitWidthTitle: "Fit width",
  compileErrorTitle: "Compilation failed",
  compileErrorSubtitle: "The PDF preview was cleared because errors occurred. Fix the issues below and compile again.",
  pdfRenderError: "Failed to render the PDF file.",
  logsBtn: "Logs",
  copyLogsBtn: "Copy logs",
  copyLogsCopied: "Logs copied!",
  downloadPdfTitle: "Download PDF",
  noLogsYet: "No compilation logs available yet.",
  welcomeTitle: "Welcome to LocalTeX",
  welcomeHint: "Use File → Open Folder or Clone from GitHub to get started.",
  welcomeSubtitle: "Local-first LaTeX editor with bundled Tectonic & Biber, built-in Git, and an MCP server for AI agents.",
  newProjectBtn: "New Project",
  openFolderBtn: "Open Folder",
  cloneRepoBtn: "Clone from GitHub",
  welcomeShortcutsTitle: "What you can do here",
  welcomeTips: [
    { title: "Ctrl + S", desc: "Saves the current file and compiles the PDF automatically." },
    { title: "Focus Mode (F11)", desc: "Fullscreen, smoothly hides the sidebar, and enables debounced auto-compile." },
    { title: "Blocks & Autocomplete (\\)", desc: "Split paragraphs on blank lines and type \\ to autocomplete LaTeX commands." },
    { title: "Locate in PDF & MCP", desc: "Click ⌖ on blocks to jump to the PDF page or connect AI agents at localhost:43120." },
  ],
  newProjectTitle: "Create New LaTeX Project",
  projectNameLabel: "Project name (folder)",
  projectNamePlaceholder: "e.g. my-paper-2026",
  parentFolderLabel: "Parent folder",
  chooseFolderBtn: "Choose folder...",
  templateLabel: "Template",
  templateBlank: "Blank (Simple article)",
  templateIeee: "IEEE Conference (IEEEtran)",
  templateAcm: "ACM Conference (acmart / sigconf)",
  templateSbc: "SBC Conference (offline sbc-template)",
  templateFromFile: "From file (.tex or .zip)",
  templateFileLabel: "Template file (.tex or .zip)",
  chooseTemplateFileBtn: "Choose file...",
  createProjectBtn: "Create Project",
  creatingProjectBtn: "Creating...",
  cancelBtn: "Cancel",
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
    "This folder is not a Git repository yet. Initialize on branch main or connect directly to a remote URL.",
  gitInitMain: "Initialize Git (main)",
  gitConnectRemoteTitle: "Connect to a remote repository",
  gitConnectRemoteHint: "Paste the repository URL (ideal for newly created GitHub repos):",
  gitRemoteUrlPlaceholder: "https://github.com/user/repo.git",
  gitConnectBtn: "Connect",
  gitIdentityTitle: "Git identity for this project",
  gitUserNamePlaceholder: "Your name (user.name)",
  gitUserEmailPlaceholder: "you@example.com (user.email)",
  gitSaveIdentityBtn: "Save identity",
  gitIdentitySaved: "Local Git identity saved!",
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
    { key: "F11", desc: "Toggles Focus Mode (fullscreen, collapsed sidebar, and debounced auto-compile toggle)." },
    { key: "Ctrl + Z / Ctrl + Y", desc: "Undoes and redoes text edits and block actions." },
    { key: "\\ (Autocomplete)", desc: "Type \\ in .tex files to autocomplete LaTeX commands, environments, and \\ref{}." },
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
  historyTab: "Historial",
  historyEmpty: "Aún no hay cambios registrados. Guarda un archivo o edita vía MCP.",
  historyLoading: "Cargando historial...",
  historyFilterAll: "Todos",
  historyFilterUser: "Tú",
  historyFilterAi: "IA",
  historyOnlyActiveFile: "Solo archivo abierto",
  historyAuthorYou: "Tú",
  historyRefreshTitle: "Actualizar historial",
  historyTruncatedHint: "Diff truncado en el límite de 30 líneas.",
  historyOpenFileTitle: "Abrir archivo",
  newFileTitle: "Nuevo archivo (.tex, .bib, .sty)",
  newFolderTitle: "Nueva carpeta",
  importImagesTitle: "Importar imágenes",
  refreshFilesTitle: "Actualizar archivos (F5)",
  externalChangeBanner: "Este archivo fue modificado en el disco fuera del editor.",
  reloadFromDiskBtn: "Recargar",
  keepLocalDraftBtn: "Ignorar",
  aiBadgeLabel: "IA",
  aiEditingFileTooltip: (owners, blockCount, isWholeFile) =>
    isWholeFile
      ? `${owners} está editando el archivo completo`
      : `${owners} está editando ${blockCount} ${blockCount === 1 ? "bloque" : "bloques"} en este archivo`,
  aiEditingCodeLockTitle: "La IA está editando este archivo",
  aiEditingCodeLockOwners: (owners) => `Agente activo: ${owners}`,
  aiEditingCodeLockHint:
    "El Modo Código está bloqueado temporalmente mientras la IA edita este archivo para evitar sobrescrituras. Usa el Modo Bloques para editar otras secciones en paralelo.",
  switchToBlocksModeBtn: "Ir al Modo Bloques",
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
  splitBlockBtn: "Dividir en párrafos",
  locateInPdf: "Ubicar en PDF",
  focusModeBtn: "Modo Enfoque (F11)",
  exitFocusModeBtn: "Salir de Enfoque (F11 / Esc)",
  autoCompileBtn: "Auto-compilar (2s)",
  pdfPreview: "Vista previa PDF",
  pdfPageBadge: (page) => `Pág. ${page}`,
  pdfPageOf: (current, total) => `Pág. ${current} / ${total}`,
  zoomInTitle: "Acercar zoom",
  zoomOutTitle: "Alejar zoom",
  zoomResetTitle: "Restablecer zoom (100%)",
  fitWidthTitle: "Ajustar al ancho",
  compileErrorTitle: "Error de compilación",
  compileErrorSubtitle: "La vista previa del PDF se ocultó porque hubo errores. Corrige los problemas y vuelve a compilar.",
  pdfRenderError: "No se pudo renderizar el archivo PDF.",
  logsBtn: "Logs",
  copyLogsBtn: "Copiar logs",
  copyLogsCopied: "¡Logs copiados!",
  downloadPdfTitle: "Descargar PDF",
  noLogsYet: "Aún no hay logs de compilación disponibles.",
  welcomeTitle: "Bienvenido a LocalTeX",
  welcomeHint: "Usa Archivo → Abrir Carpeta o Clonar desde GitHub para empezar.",
  welcomeSubtitle: "Editor LaTeX local con Tectonic y Biber incluidos, Git integrado y servidor MCP para agentes de IA.",
  newProjectBtn: "Nuevo Proyecto",
  openFolderBtn: "Abrir Carpeta",
  cloneRepoBtn: "Clonar desde GitHub",
  welcomeShortcutsTitle: "Qué puedes hacer aquí",
  welcomeTips: [
    { title: "Ctrl + S", desc: "Guarda el archivo actual y compila el PDF automáticamente." },
    { title: "Modo Enfoque (F11)", desc: "Pantalla completa, oculta la barra lateral y activa auto-compilación con debounce." },
    { title: "Bloques y Autocompletado (\\)", desc: "Divide párrafos con líneas en blanco y escribe \\ para completar comandos LaTeX." },
    { title: "Ubicar en PDF y MCP", desc: "Usa ⌖ en bloques para ir a la página en el PDF o conecta agentes en localhost:43120." },
  ],
  newProjectTitle: "Crear Nuevo Proyecto LaTeX",
  projectNameLabel: "Nombre del proyecto (carpeta)",
  projectNamePlaceholder: "ej.: mi-articulo-2026",
  parentFolderLabel: "Carpeta de destino",
  chooseFolderBtn: "Elegir carpeta...",
  templateLabel: "Plantilla (Template)",
  templateBlank: "En blanco (Artículo simple)",
  templateIeee: "Conferencia IEEE (IEEEtran)",
  templateAcm: "Conferencia ACM (acmart / sigconf)",
  templateSbc: "Conferencia SBC (sbc-template offline)",
  templateFromFile: "Desde archivo (.tex o .zip)",
  templateFileLabel: "Archivo de plantilla (.tex o .zip)",
  chooseTemplateFileBtn: "Elegir archivo...",
  createProjectBtn: "Crear Proyecto",
  creatingProjectBtn: "Creando...",
  cancelBtn: "Cancelar",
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
    "Esta carpeta aún no es un repositorio Git. Inicialízala en la rama main o conéctala directamente a una URL remota.",
  gitInitMain: "Inicializar Git (main)",
  gitConnectRemoteTitle: "Conectar a un repositorio remoto",
  gitConnectRemoteHint: "Pega la URL del repositorio (ideal para repos recién creados en GitHub):",
  gitRemoteUrlPlaceholder: "https://github.com/usuario/repo.git",
  gitConnectBtn: "Conectar",
  gitIdentityTitle: "Identidad Git de este proyecto",
  gitUserNamePlaceholder: "Tu nombre (user.name)",
  gitUserEmailPlaceholder: "tu@correo.com (user.email)",
  gitSaveIdentityBtn: "Guardar identidad",
  gitIdentitySaved: "¡Identidad Git local guardada!",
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
    { key: "F11", desc: "Activa/desactiva el Modo Enfoque (pantalla completa, barra lateral oculta y toggle de auto-compilación)." },
    { key: "Ctrl + Z / Ctrl + Y", desc: "Deshace y rehace ediciones de texto y bloques." },
    { key: "\\ (Autocompletado)", desc: "Escribe \\ en archivos .tex para completar comandos, entornos y \\ref{}." },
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
