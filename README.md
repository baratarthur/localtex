# LocalTeX

Editor LaTeX local com **preview em tempo real** e **servidor MCP (Model Context Protocol)** embutido, permitindo que agentes de IA (como o Antigravity) colaborem na escrita e revisão de documentos sem conflitar com as edições do usuário.

---

## Visão Geral

O **LocalTeX** combina uma aplicação desktop (**Tauri v2** + backend **Rust**) com um servidor **MCP via Streamable HTTP** rodando no mesmo processo. Dessa forma, existe uma **fonte única de verdade** para arquivos, compilação e locks em memória — qualquer bloqueio feito por um agente aparece instantaneamente na interface.

```text
                        ┌───────────────────────────────────────────────┐
[Usuário] ────────────▶ │  apps/desktop (Tauri v2: Editor + PDF.js)     │
                        │        │                                      │
                        │        ▼                                      │
[Agente IA] ─(HTTP MCP)─▶  localtex-mcp  ──▶  localtex-core             │
                        │  (/mcp)             ├─ Projetos Locais        │
                        │                     ├─ Parser de Blocos .tex  │
                        │                     ├─ Gerenciador de Locks   │
                        │                     └─ LatexCompiler (trait)  │
                        │                            ├── Tectonic       │
                        │                            └── latexmk        │
                        └───────────────────────────────────────────────┘
```

---

## Instalação (Windows, macOS e Linux)

Baixe o instalador da sua plataforma na página de **[GitHub Releases](https://github.com/baratarthur/localtex/releases)**. Todos os pacotes já incluem o compilador **Tectonic** embutido.

| Plataforma | Arquivo | Observações |
| :--- | :--- | :--- |
| **Windows (x64)** | `LocalTeX_<versão>_x64_en-US.msi` | Instalador MSI padrão (WiX). |
| **macOS (Apple Silicon — M1/M2/M3/M4)** | `LocalTeX_<versão>_aarch64.dmg` | Arraste `LocalTeX.app` para `Applications`. |
| **macOS (Intel)** | `LocalTeX_<versão>_x64.dmg` | Arraste `LocalTeX.app` para `Applications`. |
| **Linux (Arch / universal)** | `LocalTeX_<versão>_amd64.AppImage` | Dê permissão (`chmod +x LocalTeX_*.AppImage`) e execute. No Arch, se necessário instale `fuse2` (`sudo pacman -S fuse2`). |
| **Linux (Arch — pacote nativo)** | `packaging/arch/PKGBUILD` | Instale nativamente via `cd packaging/arch && makepkg -si` após publicar a release correspondente. |
| **Linux (Ubuntu / Debian)** | `LocalTeX_<versão>_amd64.deb` | Instale com `sudo apt install ./LocalTeX_*_amd64.deb`. |

### Como abrir sem assinatura digital (Windows e macOS)

Como o LocalTeX é um projeto independente e **ainda não possui certificado pago de assinatura de código**, o Windows e o macOS exibem um aviso de segurança na primeira abertura:

- **Windows (Microsoft Defender SmartScreen — "O Windows protegeu o computador"):**
  1. Na janela azul do SmartScreen, clique em **"Mais informações"** (*More info*).
  2. Clique em **"Executar assim mesmo"** (*Run anyway*).
  3. *(Opcional via PowerShell, antes de abrir o instalador):*
     ```powershell
     Unblock-File .\LocalTeX_*_x64_*.msi
     ```

- **macOS (Gatekeeper — "não pode ser aberto" ou "app está danificado"):**
  1. Arraste o `LocalTeX.app` para a pasta **Aplicativos** (`/Applications`).
  2. Abra o **Terminal** e remova o atributo de quarentena do download:
     ```bash
     xattr -cr /Applications/LocalTeX.app
     ```
  3. Abra o LocalTeX normalmente. *(Alternativa pela interface: tente abrir o app → vá em **Ajustes do Sistema → Privacidade e Segurança** → clique em **Abrir Mesmo Assim**.)*

---

## Conectar o Servidor MCP nas plataformas de IA

Com o **LocalTeX aberto**, o servidor MCP fica ativo automaticamente via **Streamable HTTP** em:

```text
http://localhost:43120/mcp
```

> **Dica:** mantenha o aplicativo LocalTeX aberto enquanto o agente de IA utiliza as ferramentas MCP.

### Google Antigravity
- Documentação: [Google Antigravity](https://antigravity.google/)
- Adicione o servidor MCP nas configurações de MCP (`mcp_config.json` ou painel **MCP Servers**):
```json
{
  "mcpServers": {
    "localtex": {
      "serverUrl": "http://localhost:43120/mcp"
    }
  }
}
```

### Claude Code
- Documentação: [Claude Code — MCP](https://docs.anthropic.com/en/docs/claude-code/mcp)
- Adicione direto pelo terminal:
```bash
claude mcp add --transport http localtex http://localhost:43120/mcp
```

### OpenCode
- Documentação: [OpenCode — MCP Servers](https://opencode.ai/docs/mcp-servers/)
- Pelo terminal:
```bash
opencode mcp add localtex --url http://localhost:43120/mcp
```
- Ou no arquivo `opencode.json` / `opencode.jsonc`:
```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "localtex": {
        "type": "remote",
        "url": "http://localhost:43120/mcp",
        "oauth": false
      }
    }
  }
}
```

### OpenAI Codex CLI
- Documentação: [OpenAI Codex — MCP](https://developers.openai.com/codex/mcp/)
- Pelo terminal:
```bash
codex mcp add localtex --url http://localhost:43120/mcp
```
- Ou em `~/.codex/config.toml` (ou `.codex/config.toml` no projeto):
```toml
[mcp_servers.localtex]
url = "http://localhost:43120/mcp"
```

### Cursor
- Documentação: [Cursor — Model Context Protocol](https://docs.cursor.com/context/model-context-protocol)
- Adicione em `~/.cursor/mcp.json` (global) ou `.cursor/mcp.json` (no projeto):
```json
{
  "mcpServers": {
    "localtex": {
      "url": "http://localhost:43120/mcp"
    }
  }
}
```

### Meta Muse (Muse Code)
- Adicione em `~/.config/muse/settings.json`:
```json
{
  "mcp_servers": {
    "localtex": {
      "transport": "streamable_http",
      "url": "http://localhost:43120/mcp",
      "mode": "optional"
    }
  }
}
```
- Depois, dentro do Muse Code, confirme a conexão com `/mcp`.

### VS Code / GitHub Copilot
- Documentação: [VS Code — Use MCP servers](https://code.visualstudio.com/docs/copilot/chat/mcp-servers)
- Adicione em `.vscode/mcp.json`:
```json
{
  "servers": {
    "localtex": {
      "type": "http",
      "url": "http://localhost:43120/mcp"
    }
  }
}
```

---

## Build Local e Publicação de Releases

### Build local (gera o instalador do seu sistema operacional atual)
```bash
# 1. Baixa o sidecar Tectonic para o seu sistema operacional
node scripts/fetch-tectonic.mjs

# 2. Instala dependências do frontend e gera o pacote Tauri
cd apps/desktop
npm install
npm run tauri build
```

### Gerar Release multiplataforma automática (Windows + macOS + Linux)
O workflow [`.github/workflows/release.yml`](.github/workflows/release.yml) compila automaticamente `.msi` (Windows), `.dmg` (macOS Apple Silicon e Intel) e `.AppImage`/`.deb` (Linux) via GitHub Actions:

1. Atualize a versão em `Cargo.toml`, `apps/desktop/package.json`, `apps/desktop/src-tauri/tauri.conf.json` e `packaging/arch/PKGBUILD`.
2. Crie e envie a tag:
   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```
3. Aguarde a conclusão do workflow na aba **Actions** do GitHub e publique o rascunho criado em **Releases**.

---

## Escopo: v1 (MVP) vs. v2

### v1 (MVP)
- **UI Desktop (Tauri v2):** editor de arquivos do projeto, destaque visual para parágrafos/arquivos bloqueados por agentes, seletor de motor de compilação e preview de PDF.
- **Projetos locais:** abrir e gerenciar projetos a partir de pastas no disco.
- **Abstração de compilador:** seleção manual na UI entre **Tectonic** (Rust) e **`latexmk`** (TeX Live / MiKTeX).
- **Colaboração segura via MCP (Streamable HTTP):** leitura de projetos, arquivos e imagens, sistema de locks com TTL e edição de parágrafos em `.tex`.
- **Escopo de edição:** foco em escrita de conteúdo `.tex` (modificação/gerenciamento de bibliotecas e pacotes fica fora do v1).

### v2 (Futuro)
- Conexão e sincronização direta com repositórios do **GitHub**.
- Seleção **automática** do melhor compilador (com fallback automático caso um motor falhe por pacotes legados).
- Recursos avançados de bibliografia e SyncTeX bidirecional.

---

## Arquitetura de Módulos (Rust Workspace)

```text
localtex/
├── crates/
│   ├── localtex-core/     # Domínio puro (sem dependência de UI ou HTTP)
│   │   ├── project/       # Descoberta e acesso seguro (sandbox) a pastas locais
│   │   ├── blocks/        # Parser de .tex em blocos com block_id estável
│   │   ├── locks/         # Locks por bloco (.tex) e por arquivo (.bib/.sty) com TTL
│   │   └── compiler/      # Trait LatexCompiler + implementações (Tectonic, latexmk) + parser de logs
│   └── localtex-mcp/      # Camada de protocolo MCP (Streamable HTTP) ligada ao localtex-core
└── apps/
    └── desktop/           # Aplicação Tauri v2 (backend Rust + frontend Web com editor e PDF.js)
```

### Decisões-chave de arquitetura
- **Estado único no processo desktop:** ao servir o MCP via **Streamable HTTP** (`http://localhost:<PORT>/mcp`) diretamente do backend Tauri, evitamos IPC entre múltiplos processos e garantimos atualização imediata de locks na UI.
- **Core desacoplado:** `localtex-core` não conhece Tauri nem MCP, permitindo testar parser de blocos, regras de lock e compilação de forma isolada.

---

## Sistema de Blocos e Locks

Para permitir edição concorrente sem que o usuário e o agente sobrescrevam o mesmo trecho:

1. **Granularidade:**
   - **Arquivos `.tex`:** lock em nível de **bloco/parágrafo**.
   - **Arquivos `.bib` e `.sty`:** lock em nível de **arquivo** inteiro.
2. **Segmentação de `.tex` e `block_id` estável:**
   - Um `.tex` é dividido em blocos separados por linhas em branco, tratando ambientes `\begin{...}...\end{...}` como um bloco atômico.
   - Cada bloco recebe um **`block_id` estável durante a sessão** (ex.: `blk_a1f9`). Assim, se o usuário inserir um parágrafo acima, o lock do agente continua apontando para o bloco correto sem deslocamento de índice.
3. **Expiração (TTL):**
   - Todo lock expira automaticamente após **3 minutos de inatividade**, evitando que um bloco fique travado permanentemente se o agente desconectar ou travar.
   - Operações válidas no bloco renovam o contador de inatividade; a liberação pode ser feita explicitamente via `unlock`.
4. **Visibilidade na UI:**
   - Blocos ou arquivos bloqueados por um agente são destacados visualmente no editor (e bloqueados contra edição acidental do usuário até o `unlock` ou expiração do TTL).

---

## Abstração de Compiladores

Todos os motores implementam uma interface comum (`LatexCompiler`) em `localtex-core`:

- **`TectonicCompiler`:** binário moderno em Rust que baixa pacotes sob demanda automaticamente.
- **`LatexmkCompiler`:** wrapper sobre `latexmk` (TeX Live / MiKTeX) para máxima compatibilidade com pacotes antigos/específicos.
- **Segurança:** compilação sempre executada sem `--shell-escape` por padrão e com timeout configurável.
- **Saída estruturada:** logs `.log` são parseados para retornar erros e warnings estruturados (`arquivo`, `linha`, `mensagem`).

---

## Contrato Inicial da API MCP (v1)

- **Transporte:** Streamable HTTP (`http://localhost:<PORT>/mcp`)

| Tool | Descrição |
| :--- | :--- |
| `list_projects` | Lista os projetos locais cadastrados no LocalTeX. |
| `list_project_files` | Lista a árvore de arquivos de um projeto específico. |
| `read_file` | Lê o conteúdo de arquivos `.tex` (retornando lista de blocos com `block_id`), `.bib` ou `.sty`. |
| `read_image` | Recupera uma imagem do projeto (ex.: figuras em PNG/JPG/SVG) para inspeção pelo agente. |
| `lock_blocks` | Solicita lock em um ou mais `block_id`s de um arquivo `.tex` (TTL: 3 min de inatividade). |
| `lock_file` | Solicita lock em nível de arquivo para `.bib` ou `.sty` (TTL: 3 min de inatividade). |
| `edit_block` | Edita o texto de um bloco `.tex` sob lock válido (renova atividade ou libera o lock). |
| `unlock` | Libera explicitamente um ou mais locks ativos. |
| `compile_project` | Compila o projeto com o motor selecionado e retorna status + diagnósticos estruturados. |

---

## Roadmap de Desenvolvimento

- [x] **Fase 1 — Design:** Arquitetura inicial, modelo de locks e contrato MCP documentados.
- [x] **Fase 2 — Core & Assembly:** Inicializar Rust Workspace (`localtex-core`, `localtex-mcp`), parser de blocos `.tex`, gerenciador de locks com TTL e primeira fatia vertical rodando.
- [x] **Fase 3 — Compilação:** Implementar trait `LatexCompiler` (`Tectonic` e `latexmk`) + parser de logs.
- [ ] **Fase 4 — Desktop UI (Tauri v2):** Editor de código com destaque de locks, seletor de compilador e preview PDF.
- [ ] **Fase 5 — Endurecimento:** Testes de concorrência, sandbox de caminhos e integração ponta a ponta com agentes MCP.
