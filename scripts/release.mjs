// Compila y publica la versión de tauri.conf.json como release de GitHub, con el latest.json que lee el actualizador.
// Uso: sube "version" en src-tauri/tauri.conf.json y corre `pnpm release`.
import { execFileSync, execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const repo = "Kaldito/SteamLibrary2.0";
const { version, productName } = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8"));
const tag = `v${version}`;
const dir = "src-tauri/target/release/bundle/nsis";
const exe = `${productName}_${version}_x64-setup.exe`;

// La llave privada vive fuera del repo; sin contraseña (se generó con `tauri signer generate --ci`).
process.env.TAURI_SIGNING_PRIVATE_KEY ??= join(homedir(), ".tauri", "steamlibrary.key");
process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ??= "";

execSync("pnpm tauri build", { stdio: "inherit" });

const latest = {
  version,
  pub_date: new Date().toISOString(),
  platforms: {
    "windows-x86_64": {
      // Si el build no firmó, esto truena antes de publicar nada.
      signature: readFileSync(join(dir, `${exe}.sig`), "utf8"),
      url: `https://github.com/${repo}/releases/download/${tag}/${exe}`,
    },
  },
};
writeFileSync(join(dir, "latest.json"), JSON.stringify(latest, null, 2));

// Falla si el tag ya existe: obliga a subir la versión antes de publicar otra vez.
execFileSync("gh", ["release", "create", tag, join(dir, exe), join(dir, "latest.json"), "--repo", repo, "--title", tag, "--generate-notes"], { stdio: "inherit" });
