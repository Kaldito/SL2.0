# SL2.0

SL2.0 es una app gratuita para Windows que muestra tu biblioteca de Steam y te ayuda a elegir qué jugar, terminarlo y recordar qué te pareció.

**SL2.0 es un proyecto personal. No está afiliada con Valve ni con Steam.**

[**Descargar en sl2app.com**](https://sl2app.com) · [todas las versiones](https://github.com/Kaldito/SL2.0/releases) · antes de instalarla, lee [cómo instalarla y qué riesgo tiene para tu cuenta de Steam](#descargar-e-instalar)

![Pestaña Perfil: el juego principal y el secundario con su avance y sus logros, la meta de la semana y los juegos terminados](docs/perfil.png)

*Los datos de las capturas son inventados.*

## Qué puedes hacer

Con sólo iniciar sesión en Steam:

- **Ver tu biblioteca** junto con los juegos que te presta tu familia de Steam, con tus horas jugadas. Puedes buscar, filtrar y ordenar.
- **Dejar que el azar elija.** Si no sabes qué jugar, tira el dado en la pestaña Descubrir.

Si además te unes a SL2.0, con el botón **Unirme con Steam** de la pestaña Usuarios:

- **Elegir un juego principal y uno secundario**, y ver en tu perfil cuánto llevas y sus logros. Al cerrar uno de ellos tras jugar 5 minutos o más, un aviso te dice cuánto avanzaste.
- **Descartar juegos** para que no vuelvan a salir en Descubrir.
- **Calificar y reseñar lo que terminas** y guardarlo en tu diario. Si quieres, también puedes publicar la reseña en Steam.
- **Ponerte una meta** de minutos al día y días por semana, con calendario y racha.
- **Ver quién más usa la app.** Compartir tu perfil es opcional y viene apagado.

Unirte es gratis y opcional. Estas funciones lo necesitan porque guardan datos en el servidor de SL2.0; [más abajo](#privacidad) está cuáles.

![Pestaña Biblioteca: portadas de los juegos con sus horas, buscador y filtros](docs/biblioteca.png)

![Pestaña Descubrir: un juego elegido al azar, con botones para jugarlo, tirar otra vez o no volver a verlo](docs/descubrir.png)

## Descargar e instalar

Necesitas Windows de 64 bits, internet y una cuenta de Steam. La app está sólo en español.

> **Antes de iniciar sesión:** SL2.0 usa tu sesión de Steam de una forma que Valve no ha autorizado, y Valve podría restringir tu cuenta. No sabemos qué tan probable es. Si no quieres correr ese riesgo, no uses esa cuenta. En [Seguridad](SECURITY.md) está explicado qué hace la app con tu sesión y qué riesgos tiene.

1. Descárgala desde [sl2app.com](https://sl2app.com). También puedes abrir la [última versión](https://github.com/Kaldito/SL2.0/releases/latest) y, en **Assets**, bajar el archivo que termina en `x64-setup.exe`.
2. Ábrelo y sigue los pasos. No pide permisos de administrador.
3. Inicia sesión en la página de Steam que abre la app.

Cada vez que la abres, la app busca si hay una versión nueva y te pregunta antes de instalarla. Al cerrar la ventana sigue abierta junto al reloj de Windows; para salir del todo, haz clic derecho en su icono y elige **Salir de SL2.0**.

### Si Windows muestra un aviso

Es normal que Windows diga que protegió tu PC o que no reconoce la app: el instalador no tiene una firma digital que Windows reconozca. El aviso no significa que haya encontrado un virus, pero tampoco que haya comprobado que la app es segura.

- **Si la descargaste de sl2app.com o de este repositorio y quieres continuar**, pulsa **Más información** y luego **Ejecutar de todas formas**.
- **Si quieres comprobar el archivo**, GitHub muestra su código SHA-256 junto a cada descarga. En PowerShell, `Get-FileHash` seguido de la ruta del archivo te da el del tuyo: si son iguales, sin importar mayúsculas ni el prefijo `sha256:`, es el mismo archivo que se publicó.
- **Si tienes activado Smart App Control** (Control inteligente de aplicaciones), Windows puede bloquear el instalador sin darte la opción de continuar. En ese caso, por ahora no podrás instalar SL2.0. No te recomendamos desactivar esa protección para usarla.

## Privacidad

- **Tu contraseña de Steam** la escribes en la página de Steam. SL2.0 no la ve ni la guarda.
- **Tu sesión de Steam** se queda en tu computadora y la app la usa sólo con Steam. No se manda al servidor de SL2.0.
- **Si no te unes**, no guardamos nada tuyo en el servidor.
- **Si te unes**, guardamos tu SteamID, tu nombre, tu avatar, los juegos que elijas, tus calificaciones y reseñas, y tu historial en Descubrir. Los demás usuarios que se unieron ven tu nombre y tu avatar, y su app recibe tu SteamID.
- **Si te pones una meta**, guardamos también cuánto juegas cada día a tu juego principal y al secundario.
- **Si compartes tu perfil**, guardamos además tu biblioteca y tus horas, y los demás usuarios que se unieron pueden ver tu perfil, con tus reseñas.

No vendemos tus datos ni los usamos para publicidad, y puedes pedir que los borremos. El detalle está en el [aviso de privacidad](PRIVACY.md), junto con las [reglas para las reseñas](PRIVACY.md#reglas-para-las-reseñas).

## Colabora

Me gustaría que SL2.0 fuera un proyecto vivo, así que cualquiera que quiera colaborar es bienvenido. Hay dos formas:

- **Escríbeme.** Cuéntame tu idea o la falla que encontraste en un [issue](https://github.com/Kaldito/SL2.0/issues) o a **dantekaled100@gmail.com**. Los issues son públicos: no pongas ahí datos personales.
- **Abre un pull request** contra la rama `develop`, no contra `main`. Yo lo reviso y, si me gusta la funcionalidad, la sumamos a la app.

Si tu idea es grande, platícamela antes de programarla: no puedo prometer que aceptaré todo y no quiero que trabajes de más. Lo que aportes se publica bajo la misma [licencia MIT](LICENSE) del proyecto.

Si encontraste una falla de seguridad, no abras un issue: sigue los pasos de [Seguridad](SECURITY.md).

## Licencia

El código de SL2.0 es de Dante Kaled y se publica bajo la [licencia MIT](LICENSE): puedes usarlo, modificarlo y compartirlo, incluso en proyectos comerciales, si conservas el aviso de copyright y el texto de la licencia. Se ofrece sin garantía.

- Los componentes de `src/components/ui` vienen de [shadcn/ui](https://github.com/shadcn-ui/ui), Copyright (c) 2023 shadcn, también con licencia MIT.
- Las portadas, los nombres y las marcas de los juegos, incluidos los que salen en las capturas, son de sus dueños y no están bajo la licencia de este proyecto. Steam es una marca de Valve Corporation.

## Para programadores

La app usa [Tauri 2](https://v2.tauri.app/): Rust por dentro y React 19 con TypeScript en la interfaz.

| Carpeta | Qué contiene |
|---|---|
| `src/` | La interfaz: React, Vite, Tailwind CSS v4 y shadcn/ui |
| `src-tauri/` | La app de escritorio |
| `src-tauri/crates/core/` | La lógica, sin depender de Tauri |
| `server/` | La API: un Cloudflare Worker con base de datos D1. Es un proyecto de pnpm aparte |

Necesitas la versión más reciente de Node.js 24 o 26, [pnpm](https://pnpm.io/es/installation), Rust 1.90 o posterior y los [requisitos de Tauri para Windows](https://v2.tauri.app/start/prerequisites/).

```bash
git clone -b develop https://github.com/Kaldito/SL2.0.git
cd SL2.0
pnpm install
pnpm tauri dev      # abre la app en modo desarrollo
pnpm check          # revisa los tipos
pnpm test           # tests de la interfaz
```

Los tests de la lógica se corren desde `src-tauri/`:

```bash
cargo test -p steamlibrary-core
```

- Si tienes SL2.0 instalada, sal de ella desde su icono junto al reloj antes de usar `pnpm tauri dev`: sólo puede haber una abierta. El modo desarrollo usa la misma sesión de Steam que la app instalada.
- En modo desarrollo, la app busca el servidor en tu computadora (`127.0.0.1:8787`). Sin él funcionan la biblioteca y la tirada de Descubrir; lo que requiere unirse, no.
- `pnpm tauri build` y `pnpm release` son para publicar versiones y necesitan la llave privada de firma, que no está en el repositorio.

En [CLAUDE.md](CLAUDE.md) están la arquitectura, cómo levantar el servidor y las convenciones de commits. En [DESIGN.md](DESIGN.md), las reglas de diseño de la interfaz.
