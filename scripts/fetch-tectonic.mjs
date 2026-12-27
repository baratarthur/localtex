#!/usr/bin/env node
/**
 * Baixa o binário oficial do Tectonic para o target Rust informado (ou o target da máquina atual)
 * e posiciona no diretório de sidecars do Tauri (`apps/desktop/src-tauri/binaries/`).
 *
 * Uso:
 *   node scripts/fetch-tectonic.mjs
 *   node scripts/fetch-tectonic.mjs --target aarch64-apple-darwin
 *   node scripts/fetch-tectonic.mjs --target x86_64-unknown-linux-gnu --force
 */

import { chmodSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const TECTONIC_VERSION = process.env.TECTONIC_VERSION || "0.15.0";

const TARGET_EXT = {
  "x86_64-pc-windows-msvc": { archive: "zip", bin: "tectonic.exe", outExt: ".exe" },
  "aarch64-apple-darwin": { archive: "tar.gz", bin: "tectonic", outExt: "" },
  "x86_64-apple-darwin": { archive: "tar.gz", bin: "tectonic", outExt: "" },
  "x86_64-unknown-linux-gnu": { archive: "tar.gz", bin: "tectonic", outExt: "" },
};

function detectHostTarget() {
  const { platform, arch } = process;
  if (platform === "win32" && arch === "x64") return "x86_64-pc-windows-msvc";
  if (platform === "darwin" && arch === "arm64") return "aarch64-apple-darwin";
  if (platform === "darwin" && arch === "x64") return "x86_64-apple-darwin";
  if (platform === "linux" && arch === "x64") return "x86_64-unknown-linux-gnu";
  throw new Error(`Plataforma/arquitetura não suportada automaticamente: ${platform}/${arch}. Informe --target.`);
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
  console.log(`[fetch-tectonic] Baixando ${url}`);
  const res = await fetch(url, {
    redirect: "follow",
    headers: { "User-Agent": "localtex-build-script" },
  });
  if (!res.ok) {
    throw new Error(`Falha ao baixar ${url}: HTTP ${res.status} ${res.statusText}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(destPath, buf);
}

async function main() {
  const { target, force } = parseArgs(process.argv.slice(2));
  const spec = TARGET_EXT[target];
  if (!spec) {
    throw new Error(
      `Target não suportado: "${target}". Suportados: ${Object.keys(TARGET_EXT).join(", ")}`
    );
  }

  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const repoRoot = resolve(scriptDir, "..");
  const binariesDir = join(repoRoot, "apps", "desktop", "src-tauri", "binaries");
  mkdirSync(binariesDir, { recursive: true });

  const finalPath = join(binariesDir, `tectonic-${target}${spec.outExt}`);
  if (existsSync(finalPath) && !force) {
    console.log(`[fetch-tectonic] Sidecar já existe em ${finalPath} (use --force para baixar novamente).`);
    return;
  }

  const assetName = `tectonic-${TECTONIC_VERSION}-${target}.${spec.archive}`;
  const url = `https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%40${TECTONIC_VERSION}/${assetName}`;

  const workDir = mkdtempSync(join(tmpdir(), "localtex-tectonic-"));
  const archivePath = join(workDir, assetName);

  try {
    await downloadFile(url, archivePath);

    if (spec.archive === "zip") {
      if (process.platform === "win32") {
        execFileSync(
          "powershell",
          [
            "-NoProfile",
            "-Command",
            `Expand-Archive -LiteralPath '${archivePath.replace(/'/g, "''")}' -DestinationPath '${workDir.replace(/'/g, "''")}' -Force`,
          ],
          { stdio: "inherit" }
        );
      } else {
        execFileSync("unzip", ["-o", archivePath, "-d", workDir], { stdio: "inherit" });
      }
    } else {
      execFileSync("tar", ["-xzf", archivePath, "-C", workDir], { stdio: "inherit" });
    }

    const extractedBin = join(workDir, spec.bin);
    if (!existsSync(extractedBin)) {
      throw new Error(`Binário esperado "${spec.bin}" não encontrado após extrair ${assetName}`);
    }

    if (existsSync(finalPath)) {
      rmSync(finalPath, { force: true });
    }
    renameSync(extractedBin, finalPath);

    if (spec.outExt === "") {
      chmodSync(finalPath, 0o755);
    }

    console.log(`[fetch-tectonic] Pronto: ${finalPath}`);
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(`[fetch-tectonic] Erro: ${err.message}`);
  process.exit(1);
});
