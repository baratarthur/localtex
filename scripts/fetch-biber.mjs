#!/usr/bin/env node
/**
 * Baixa o binário oficial standalone do Biber para o target Rust informado (ou o target da máquina atual)
 * e posiciona no diretório de sidecars do Tauri (`apps/desktop/src-tauri/binaries/`).
 *
 * Uso:
 *   node scripts/fetch-biber.mjs
 *   node scripts/fetch-biber.mjs --target aarch64-apple-darwin
 *   node scripts/fetch-biber.mjs --target x86_64-unknown-linux-gnu --force
 */

import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BIBER_VERSION = process.env.BIBER_VERSION || "2.17";
const BIBER_BASE = `https://sourceforge.net/projects/biblatex-biber/files/biblatex-biber/${BIBER_VERSION}/binaries`;

const TARGET_SPEC = {
  "x86_64-pc-windows-msvc": {
    url: `${BIBER_BASE}/Windows/biber-MSWIN64.zip/download`,
    archive: "zip",
    archiveName: "biber-MSWIN64.zip",
    bin: "biber.exe",
    outExt: ".exe",
  },
  "aarch64-apple-darwin": {
    url: `${BIBER_BASE}/MacOS/biber-darwin_universal.tar.gz/download`,
    archive: "tar.gz",
    archiveName: "biber-darwin_universal.tar.gz",
    bin: "biber",
    outExt: "",
  },
  "x86_64-apple-darwin": {
    url: `${BIBER_BASE}/MacOS/biber-darwin_universal.tar.gz/download`,
    archive: "tar.gz",
    archiveName: "biber-darwin_universal.tar.gz",
    bin: "biber",
    outExt: "",
  },
  "x86_64-unknown-linux-gnu": {
    url: `${BIBER_BASE}/Linux/biber-linux_x86_64.tar.gz/download`,
    archive: "tar.gz",
    archiveName: "biber-linux_x86_64.tar.gz",
    bin: "biber",
    outExt: "",
  },
};

function detectHostTarget() {
  const { platform, arch } = process;
  if (platform === "win32" && arch === "x64") return "x86_64-pc-windows-msvc";
  if (platform === "darwin" && arch === "arm64") return "aarch64-apple-darwin";
  if (platform === "darwin" && arch === "x64") return "x86_64-apple-darwin";
  if (platform === "linux" && arch === "x64") return "x86_64-unknown-linux-gnu";
  throw new Error(
    `Plataforma/arquitetura não suportada automaticamente: ${platform}/${arch}. Informe --target.`
  );
}

function parseArgs(argv) {
  let target = null;
  let force = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--target" && argv[i + 1]) {
      target = argv[++i];
    } else if (argv[i] === "--force") {
      force = true;
    }
  }
  return { target: target || detectHostTarget(), force };
}

async function downloadFile(url, destPath) {
  console.log(`[fetch-biber] Baixando ${url}`);
  const res = await fetch(url, {
    redirect: "follow",
    headers: { "User-Agent": "localtex-build-script/1.0" },
  });
  if (!res.ok) {
    throw new Error(`Falha ao baixar ${url}: HTTP ${res.status} ${res.statusText}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(destPath, buf);
}

function findFileRecursive(dir, filename) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      const found = findFileRecursive(full, filename);
      if (found) return found;
    } else if (entry === filename) {
      return full;
    }
  }
  return null;
}

async function main() {
  const { target, force } = parseArgs(process.argv.slice(2));
  const spec = TARGET_SPEC[target];
  if (!spec) {
    throw new Error(
      `Target não suportado: "${target}". Suportados: ${Object.keys(TARGET_SPEC).join(", ")}`
    );
  }

  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const repoRoot = resolve(scriptDir, "..");
  const binariesDir = join(repoRoot, "apps", "desktop", "src-tauri", "binaries");
  mkdirSync(binariesDir, { recursive: true });

  const finalPath = join(binariesDir, `biber-${target}${spec.outExt}`);
  if (existsSync(finalPath) && !force) {
    console.log(`[fetch-biber] Sidecar já existe em ${finalPath} (use --force para baixar novamente).`);
    return;
  }

  const workDir = mkdtempSync(join(tmpdir(), "localtex-biber-"));
  const archivePath = join(workDir, spec.archiveName);

  try {
    await downloadFile(spec.url, archivePath);

    if (spec.archive === "zip") {
      if (process.platform === "win32") {
        execFileSync("tar", ["-xf", archivePath, "-C", workDir], { stdio: "inherit" });
      } else {
        execFileSync("unzip", ["-o", archivePath, "-d", workDir], { stdio: "inherit" });
      }
    } else {
      execFileSync("tar", ["-xzf", archivePath, "-C", workDir], { stdio: "inherit" });
    }

    const extractedBin = findFileRecursive(workDir, spec.bin);
    if (!extractedBin) {
      throw new Error(`Binário esperado "${spec.bin}" não encontrado após extrair ${spec.archiveName}`);
    }

    if (existsSync(finalPath)) {
      rmSync(finalPath, { force: true });
    }
    copyFileSync(extractedBin, finalPath);

    if (spec.outExt === "") {
      chmodSync(finalPath, 0o755);
    }

    console.log(`[fetch-biber] Pronto: ${finalPath}`);
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`[fetch-biber] Erro: ${err.message}`);
  process.exit(1);
});
