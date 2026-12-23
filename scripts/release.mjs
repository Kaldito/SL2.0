// Compila y publica la versión de tauri.conf.json como release de GitHub, con el latest.json que lee el actualizador.
// Uso: sube "version" en src-tauri/tauri.conf.json y corre `pnpm release`.
import { execFileSync, execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const repo = "Kaldito/SL2.0";
const { version, productName } = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8"));
const tag = `v${version}`;

// La app muestra estas novedades al abrir la versión nueva por primera vez (src/components/whats-new-dialog.tsx).
const changelog = JSON.parse(readFileSync("src/changelog.json", "utf8"));
if (changelog[0]?.version !== version) {
  throw new Error(`Falta la entrada de ${version} al principio de src/changelog.json, con sus novedades y dónde encontrarlas.`);
}
const dir = "src-tauri/target/release/bundle/nsis";
const exe = `${productName}_${version}_x64-setup.exe`;

// Con varias cuentas en gh, la activa puede no ser la dueña del repo. Se comprueba antes de compilar: sin permiso, gh sólo dice
// al final que falta el scope "workflow".
const gh = (...args) => execFileSync("gh", args, { encoding: "utf8" }).trim();
process.env.GH_TOKEN ??= gh("auth", "token", "--user", repo.split("/")[0]);
if (gh("api", `repos/${repo}`, "--jq", ".permissions.push") !== "true") {
  throw new Error(`La cuenta de gh no puede publicar en ${repo}.`);
}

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
