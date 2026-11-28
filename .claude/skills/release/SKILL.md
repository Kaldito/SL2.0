---
name: release
description: Publica una versión nueva de SL2.0 de principio a fin. Analiza lo que hay en develop desde el último tag, decide si es mayor, menor o patch, corre las pruebas, despliega el Worker si cambió, sube la versión, abre y mergea el PR a main y corre `pnpm release`. Úsala cuando el usuario escriba /release.
disable-model-invocation: true
---

# Release de SL2.0

Sigue los pasos en orden. Usa la herramienta Bash (no PowerShell) y corre todo desde la raíz del repo, sin `cd`: los permisos de `.claude/settings.json` están escritos para estos comandos exactos. Si un paso falla, detente, explica qué falló y no sigas: ningún paso posterior se puede deshacer fácilmente.

## 1. Precondiciones

- `git status --porcelain` vacío. Si hay cambios sin commitear, detente y díselo al usuario; no los commitees ni los descartes tú.
- Rama actual `develop`. Si no, `git checkout develop`.
- `git pull` para traer lo último.
- `gh auth status` responde con sesión.
- Existe `~/.tauri/steamlibrary.key` (sin ella no se pueden firmar actualizaciones).

## 2. Analizar lo que no se ha publicado

- `git fetch --tags` (el release crea el tag en GitHub, no en local).
- Último tag: `gh release view --json tagName -q .tagName`.
- Commits: `git log --no-merges --format='%h %s%n%b' <tag>..develop`.
- Archivos: `git diff --stat <tag>..develop`, y en especial `git diff <tag>..develop -- server/`.

Si no hay commits, o sólo hay `docs`, `test`, `ci`, `build` o `chore` que no cambian nada para el usuario, dilo y propón no publicar.

## 3. Decidir la versión

La versión actual es `"version"` en `src-tauri/tauri.conf.json` (es la única que importa; la de `package.json` y los `Cargo.toml` no se usan). Con los tipos de Conventional Commits:

| Hay en los commits | Mientras sea `0.x` | Desde `1.0.0` |
|---|---|---|
| `feat!`, `fix!` o footer `BREAKING CHANGE:` | menor (`0.5.0` → `0.6.0`) | mayor (`1.2.0` → `2.0.0`) |
| algún `feat` | menor (`0.5.0` → `0.6.0`) | menor (`1.2.0` → `1.3.0`) |
| sólo `fix`, `perf`, `refactor`, `style` | patch (`0.5.0` → `0.5.1`) | patch (`1.2.0` → `1.2.1`) |

No te fíes sólo del prefijo: lee el diff. Un `fix` que cambia lo que ve el usuario puede ser `feat`, y un cambio incompatible es cualquier cosa que rompa algo para quien ya tiene la app instalada (pierde datos, pierde la sesión, cambia un formato guardado). Si algo parece incompatible y no lleva `!`, señálalo.

## 4. Confirmar con el usuario (la única pausa)

Con AskUserQuestion, muestra en una sola pregunta:

- versión actual → propuesta, y el porqué en una línea;
- resumen de los cambios agrupados (nuevo, arreglado, otros);
- si el Worker se va a desplegar y si hay cambios en la D1.

Opciones: la propuesta (Recommended), las otras dos versiones posibles, y cancelar. Desde aquí en adelante no vuelvas a preguntar salvo que algo falle.

## 5. Pruebas

Las cinco tienen que pasar:

```bash
pnpm check
pnpm test
cargo test --manifest-path src-tauri/Cargo.toml -p steamlibrary-core
pnpm -C server check
pnpm -C server test
```

## 6. Worker (sólo si cambió `server/`)

Va **antes** que la app: hay versiones viejas instaladas llamando a la API.

1. Si cambió qué datos de Steam se guardan o dónde, revisa que `PRIVACY.md` ya lo diga. Si no, detente: el aviso se actualiza antes de desplegar.
2. Si cambió `server/schema.sql`: el archivo usa `CREATE ... IF NOT EXISTS`, así que crea tablas e índices nuevos, pero **no modifica tablas existentes** (columnas nuevas, un `CHECK` distinto). Si el diff toca una tabla que ya existe, detente y dile al usuario qué `ALTER` hace falta. Si sólo agrega tablas o índices, o sólo cambian comentarios:
   ```bash
   pnpm -C server exec wrangler d1 execute sl2 --remote --file schema.sql
   ```
3. `pnpm -C server run deploy`.

## 7. Subir la versión

- Edita `"version"` en `src-tauri/tauri.conf.json`.
- `git add src-tauri/tauri.conf.json`
- `git commit -m "chore: sube la versión a <X.Y.Z>"` (sin trailer de Co-Authored-By ni atribución a Claude).
- `git push origin develop`

## 8. PR a main y merge

```bash
gh pr create --base main --head develop --title "v<X.Y.Z>" --body "<resumen del paso 4 en markdown>"
gh pr merge --merge
```

`--merge` (no squash ni rebase): así fueron los anteriores. No borres `develop`. El cuerpo del PR no lleva atribución a Claude.

## 9. Publicar

```bash
git checkout main
git pull
pnpm release
```

`pnpm release` compila el instalador en release y tarda varios minutos: córrelo con `run_in_background` y espera la notificación. Falla si el tag ya existe. Si compiló y firmó pero falló `gh release create` (ya pasó, con un aviso engañoso de que faltaba el scope `workflow`), no recompiles: revisa con `gh release view v<X.Y.Z>` que no se haya creado y reintenta sólo el `gh release create` que imprimió el error. Al terminar, comprueba con `gh release view v<X.Y.Z>` que tenga el `.exe` y `latest.json`.

## 10. Cerrar

- `git checkout develop`.
- Dale al usuario la URL del release, la versión y qué se desplegó (app, Worker, D1).
