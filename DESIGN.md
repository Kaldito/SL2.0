---
name: "SL2.0 Design System"
codename: "Liquid Cobalt & Ember"
version: "2.0.0"
theme_default: "dark"
theme_modes: ["dark", "light"]
framework: "Tailwind CSS v4 + shadcn/ui (base-nova sobre @base-ui/react)"
icon_library: "lucide-react"
colors:
  dark:
    canvas: "#070B12"
    canvas_elevated: "#0D1522"
    card: "#111A27"
    popover: "#162233"
    secondary: "#192638"
    accent: "#213148"
    foreground: "#F2F6FA"
    muted_foreground: "#95A8BE"
    subtle_foreground: "#6B7F97"
    primary: "#1C74E8"
    primary_hover: "#2B82F6"
    primary_text: "#64B5FF"
    primary_foreground: "#FFFFFF"
    ember: "#F5A524"
    ember_hover: "#FFB640"
    ember_text: "#F8B94B"
    ember_foreground: "#1A1104"
    teal: "#2CC5B3"
    teal_text: "#50DFCF"
    teal_foreground: "#061E1B"
    violet: "#B496FF"
    violet_text: "#CFB7FF"
    destructive: "#E5484D"
    destructive_text: "#FF7579"
    destructive_foreground: "#FFFFFF"
  light:
    canvas: "#FAF6EE"
    canvas_elevated: "#F2ECE2"
    card: "#FFFDF9"
    popover: "#FFFDF9"
    secondary: "#EFE8DC"
    accent: "#E7DEC9"
    foreground: "#1E1914"
    muted_foreground: "#62574C"
    subtle_foreground: "#756A5E"
    primary: "#0B63CE"
    primary_hover: "#0954B0"
    primary_text: "#0B63CE"
    primary_foreground: "#FFFFFF"
    ember: "#F5A524"
    ember_hover: "#E29518"
    ember_text: "#9A5700"
    ember_foreground: "#1A1104"
    teal: "#0C7A6E"
    teal_text: "#0A6B60"
    teal_foreground: "#FFFFFF"
    violet: "#7D57CD"
    violet_text: "#6641AD"
    destructive: "#CF2E35"
    destructive_text: "#C4252C"
    destructive_foreground: "#FFFFFF"
typography:
  sans: "'Geist Variable', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif"
  heading: "var(--font-sans)"
  mono: "ui-monospace, 'SFMono-Regular', 'Cascadia Code', Consolas, monospace"
  base_size: "14px"
  tabular_nums: true
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
  2xl: "20px"
  3xl: "26px"
  4xl: "9999px"
spacing:
  control_height_xs: "24px"
  control_height_sm: "28px"
  control_height_default: "32px"
  control_height_lg: "38px"
  control_height_hero: "48px"
  floating_top_clearance: "88px"
  floating_bottom_clearance: "104px"
components:
  style: "base-nova"
  primitives: "@base-ui/react"
  shell: "frameless-window + floating-glass-island + dynamic-now-playing-capsule + edge-to-edge-stage"
  signature_recipes:
    - "living-origami-relic-brand"
    - "floating-nav-island"
    - "now-playing-capsule"
    - "settings-glass-dialog"
    - "progressive-blur-scrim"
    - "editorial-metric-strip"
    - "button-primary"
    - "button-ember"
    - "card-glass"
    - "card-spotlight"
    - "badge-ember"
    - "badge-teal"
    - "badge-family"
---

# SL2.0 Design System — *Liquid Cobalt & Ember* (v2.0)

> **Fuente de verdad visual y de interacción para SL2.0.**  
> Tanto **Antigravity** como **Claude Code** deben consultar y respetar este documento antes de crear o modificar cualquier vista, componente o estilo en `src/`.

---

## 1. Visión y Filosofía

**SL2.0** no es un dashboard SaaS ni un panel administrativo genérico: es un **espacio personal de videojuegos** donde el **cristal líquido y la claridad espacial de Apple** (*macOS Liquid Glass, Apple TV, Apple Music, visionOS*) se encuentran con la **atmósfera nocturna, el peso táctil y el dramatismo de Steam** (*SteamOS, Big Picture, Steam Deck*).

### Qué rechazamos explícitamente
- **Nada de sidebars de panel administrativo** (`224px` fijas con grupos `EXPLORAR / SISTEMA` y `border-r`) robando espacio horizontal al escenario.
- **Nada de cabeceras rígidas encajonadas** con `border-b` cortando la ventana en dos.
- **Nada de grids de 4 tarjetas KPI genéricas** tipo plantilla SaaS.

### Los tres pilares de *Liquid Cobalt & Ember*

1. **Escenario Espacial y *Liquid Glass* (ADN Apple)**
   - **100 % lienzo *edge-to-edge***: el contenido ocupa toda la ventana y fluye por debajo del chrome flotante a través de **máscaras de desenfoque progresivo (*progressive blur scrims*)**.
   - **Chrome flotante escultórico**: una **isla de navegación de cristal líquido** flotando arriba al centro con una **lente deslizante elástica (`spring`)**, flanqueada por la marca minimalista a la izquierda y una cápsula de utilidades + controles de ventana *frameless* a la derecha.
   - **Preferencias sin fricción**: `Ajustes` abre un **modal flotante de cristal** estilo macOS/visionOS (`Ctrl+,`) sin sacarte del contexto en el que estás.
   - **Escala tipográfica editorial**: títulos protagonistas generosos (`32–42px`, tracking cerrado) y métricas editoriales integradas al lienzo, en vez de cajas repetitivas.
2. **Atmósfera Nocturna y Presencia de Juego (ADN Steam)**
   - **Espacio azul-medianoche profundo** (`#070B12` → `#0D1522`) con micro-textura óptica casi imperceptible (~1.5 %) y resplandores teatrales contextuales (Cobalt en Biblioteca/Usuarios; foco Ember + Cobalt en Descubrir).
   - **El juego activo es protagonista**: en lugar de esconderlo en un rincón, flota en la parte inferior como una **cápsula dinámica *Jugando ahora*** (inspirada en Apple Music + Dynamic Island + Steam Deck) con anillo de progreso circular, horas en vivo y repliegue automático cuando ya estás dentro de Descubrir.
   - **Inmediatez de consola y teclado**: atajos nativos (`Ctrl+1`, `Ctrl+2`, `Ctrl+3`, `Ctrl+,`), física táctil rápida y arquitectura lista para lucir portadas de juegos a pantalla completa.
3. **La firma de SL2.0: *Ember Gold* + *Ice Teal***
   - **Cobalt** (`#1C74E8` / `#64B5FF`) guía el foco, los enlaces y las acciones estándar.
   - **Ember Gold** (`#F5A524` / `#F8B94B`) se reserva **exclusivamente** para el **Juego Principal (`main`)**, el ritual de **Descubrir (`Elige por mí`)** y la meta/trofeo de completado.
   - **Ice Teal** (`#2CC5B3` / `#50DFCF`) identifica al **Juego Secundario (`secondary`)** sin competir con el foco principal.
   - En la **Carta Estelar** de Meta, los hitos llevan forma además de color: ▸ `Empezado` en Ice Teal, ◆ `100 %` en Ember y ● `Terminado` en **Violet**, que se reserva para ese hito.

### Identidad y restricción legal (Steam Web API)

- SL2.0 **no debe parecer respaldada por Valve**. Nunca usar logotipos, engranajes, gradientes oficiales ni tipografía de Valve/Steam en el chrome de la app.
- El texto legal `SL2.0 no está afiliada con Valve ni con Steam.` debe permanecer siempre visible pero discreto (`type-caption text-subtle-foreground`) en la pantalla de inicio de sesión, en el modal de **Ajustes** y en el pie del lienzo scrollable.

### Cinco principios operativos

1. **El lienzo es el escenario; el chrome flota**: ningún borde estructural divide la ventana; la separación se logra por luz, vibrancia y elevación óptica.
2. **Presupuesto de acento 80 / 15 / 5**: ~80 % lienzo nocturno y cristal neutro, ~15 % luz Cobalt y especulares, ~5 % Ember/Teal para juego activo y logros.
3. **Dark-first, Light con atmósfera propia**: modo oscuro nocturno Cobalt por defecto (`localStorage.getItem("theme") !== "light"`), y modo claro en **Alabastro Cálido / Daylight Ember** (neutros marfil cálidos y resplandor solar Ember, conservando los mismos roles semánticos de acento).
4. **Cero redundancia espacial**: la cápsula *Jugando ahora* se repliega cuando estás en *Descubrir*; los controles de ventana conviven en el mismo plano que la barra flotante.
5. **Cero ad-hoc**: todo token de color, cristal, radio, sombra y tipografía vive en `src/index.css` y se consume mediante tokens semánticos o variantes `cva`.

---

## 2. Sistema de Color y Materiales (*Liquid Glass*)

> **Formato de implementación en `src/index.css`**: usar **OKLCH** para mantener uniformidad perceptual en opacidades (`bg-primary/15`, `border-ember/30`) y mezclas `color-mix(in oklch, ...)`.

### 2.1 Modo Oscuro (`.dark` — Predeterminado)

| Token CSS | Valor OKLCH | Hex ref. | Rol / Uso | Contraste verificado |
| --- | --- | --- | --- | --- |
| `--background` | `oklch(0.145 0.016 250)` | `#070B12` | Lienzo nocturno profundo de la ventana | Base |
| `--card` | `oklch(0.212 0.020 248)` | `#111A27` | Superficie elevada 1: tarjetas, filas destacadas | Base superficie |
| `--popover` | `oklch(0.248 0.024 248)` | `#162233` | Superficie elevada 2: diálogos, menús, tooltips | Base flotante |
| `--secondary` | `oklch(0.262 0.024 248)` | `#192638` | Botones secundarios, chips neutros, controles | — |
| `--muted` | `oklch(0.232 0.020 248)` | `#141F2E` | Tracks de progreso, badge `Familia`, callouts | — |
| `--accent` | `oklch(0.298 0.028 248)` | `#213148` | Hover wash en filas, ghost buttons e ítems | — |
| `--foreground` | `oklch(0.97 0.006 248)` | `#F2F6FA` | Texto principal y títulos | **17.5:1** sobre canvas (AAA) |
| `--muted-foreground` | `oklch(0.725 0.028 248)` | `#95A8BE` | Subtítulos, horas jugadas, descripciones | **7.8:1** sobre canvas (AAA) |
| `--subtle-foreground` | `oklch(0.59 0.028 248)` | `#6B7F97` | Disclaimers legales, atajos, metadatos terciarios | **4.8:1** sobre canvas (AA) |
| `--border` | `oklch(0.93 0.02 248 / 9%)` | — | Hairlines estructurales sutiles | — |
| `--border-strong` | `oklch(0.93 0.02 248 / 17%)` | — | Bordes en hover / foco / capas flotantes | — |
| `--input` | `oklch(0.93 0.02 248 / 14%)` | — | Bordes de inputs y selects | — |
| `--specular` | `oklch(1 0 0 / 11%)` | — | Brillo especular superior 1px (`inset 0 1px 0`) | — |
| `--glass-surface` | `oklch(0.225 0.024 248 / 64%)` | — | Cristal líquido para isla superior y cápsula inferior | Base Liquid Glass |
| `--glass-surface-strong` | `oklch(0.235 0.024 248 / 82%)` | — | Cristal denso para modales (`SettingsDialog`, `AuthScreen`) | Base Floating Modal |
| `--glass-lens` | `oklch(0.96 0.015 248 / 13%)` | — | Lente deslizante activa dentro de la isla de navegación | — |
| `--glass-rim` | `oklch(0.96 0.02 248 / 16%)` | — | Borde exterior luminoso de cápsulas de cristal | — |
| `--glass-highlight` | `oklch(1 0 0 / 20%)` | — | Reflejo especular superior en cristal líquido | — |
| `--primary` | `oklch(0.565 0.195 256)` | `#1C74E8` | Relleno CTA primario | **4.6:1** con `#FFFFFF` (AA) |
| `--primary-hover` | `oklch(0.615 0.195 256)` | `#2B82F6` | Hover CTA primario | — |
| `--primary-foreground` | `oklch(0.99 0 0)` | `#FFFFFF` | Texto sobre `--primary` | — |
| `--primary-text` | `oklch(0.76 0.155 248)` | `#64B5FF` | Acentos de texto/iconos Cobalt | **8.6:1** sobre canvas (AAA) |
| `--ring` | `oklch(0.76 0.155 248)` | `#64B5FF` | Anillo de foco visible (`focus-visible`) | — |
| `--ember` | `oklch(0.785 0.162 72)` | `#F5A524` | Firma SL2.0: `Elige por mí`, anillo de progreso, trofeo | **9.2:1** con `--ember-foreground` (AAA) |
| `--ember-hover` | `oklch(0.825 0.158 74)` | `#FFB640` | Hover botón `ember` | — |
| `--ember-foreground` | `oklch(0.18 0.03 65)` | `#1A1104` | Texto sobre `--ember` | — |
| `--ember-soft` | `oklch(0.785 0.162 72 / 14%)` | — | Fondo suave badges/etiquetas `Principal` | — |
| `--ember-text` | `oklch(0.825 0.148 74)` | `#F8B94B` | Texto/iconos Ember sobre oscuro | **10.6:1** sobre canvas (AAA) |
| `--teal` | `oklch(0.755 0.125 178)` | `#2CC5B3` | Acento `Juego Secundario` | **8.1:1** con `--teal-foreground` (AAA) |
| `--teal-foreground` | `oklch(0.19 0.035 180)` | `#061E1B` | Texto sobre `--teal` sólido | — |
| `--teal-soft` | `oklch(0.755 0.125 178 / 14%)` | — | Fondo suave badge `Secundario` | — |
| `--teal-text` | `oklch(0.825 0.120 178)` | `#50DFCF` | Texto/iconos Teal sobre oscuro | **10.4:1** sobre canvas (AAA) |
| `--violet` | `oklch(0.745 0.155 295)` | `#B496FF` | Marca del hito `Terminado` en la Carta Estelar | **8.2:1** sobre canvas |
| `--violet-soft` | `oklch(0.745 0.155 295 / 15%)` | — | Fondo suave badge y filtro `Terminado` | — |
| `--violet-text` | `oklch(0.835 0.135 295)` | `#CFB7FF` | Texto/iconos Violet sobre oscuro | **11.1:1** sobre canvas (AAA) |
| `--destructive` | `oklch(0.635 0.205 23)` | `#E5484D` | Destructivo sólido | — |
| `--destructive-soft` | `oklch(0.635 0.205 23 / 15%)` | — | Fondo suave destructivo / error | — |
| `--destructive-text` | `oklch(0.74 0.175 22)` | `#FF7579` | Texto de error (`role="alert"`) y botón destructivo suave | **7.1:1** sobre canvas (AAA) |
| `--destructive-foreground` | `oklch(0.99 0 0)` | `#FFFFFF` | Texto sobre `--destructive` sólido | — |

### 2.2 Modo Claro (`:root` — Alabastro Cálido / *Daylight Ember*)

| Token CSS | Valor OKLCH | Hex ref. | Rol / Uso | Contraste verificado |
| --- | --- | --- | --- | --- |
| `--background` | `oklch(0.972 0.011 82)` | `#FAF6EE` | Lienzo alabastro cálido | Base |
| `--card` | `oklch(0.996 0.003 82)` | `#FFFDF9` | Tarjetas y superficies elevadas | Base superficie |
| `--popover` | `oklch(0.996 0.003 82)` | `#FFFDF9` | Capas flotantes | Base flotante |
| `--secondary` | `oklch(0.936 0.014 80)` | `#EFE8DC` | Botones secundarios y pills | — |
| `--muted` | `oklch(0.946 0.012 80)` | `#F2ECE2` | Tracks, badge `Familia`, callouts | — |
| `--accent` | `oklch(0.912 0.018 78)` | `#E7DEC9` | Hover wash | — |
| `--foreground` | `oklch(0.21 0.018 68)` | `#1E1914` | Texto principal | **16.0:1** sobre canvas (AAA) |
| `--muted-foreground` | `oklch(0.46 0.022 68)` | `#62574C` | Texto secundario, horas | **6.4:1** sobre canvas (AA+) |
| `--subtle-foreground` | `oklch(0.53 0.020 68)` | `#756A5E` | Disclaimers, atajos | **4.7:1** sobre canvas (AA) |
| `--border` | `oklch(0.24 0.024 68 / 11%)` | — | Hairlines estructurales | — |
| `--border-strong` | `oklch(0.24 0.024 68 / 19%)` | — | Bordes hover / capas flotantes | — |
| `--input` | `oklch(0.24 0.024 68 / 17%)` | — | Bordes de campos | — |
| `--specular` | `oklch(1 0 0 / 88%)` | — | Brillo especular superior | — |
| `--glass-surface` | `oklch(0.992 0.006 82 / 74%)` | — | Cristal líquido claro cálido | Base Liquid Glass |
| `--glass-surface-strong` | `oklch(0.996 0.004 82 / 88%)` | — | Cristal denso para modales | Base Floating Modal |
| `--glass-lens` | `oklch(1 0 0 / 94%)` | — | Lente deslizante blanca con sombra sutil | — |
| `--glass-rim` | `oklch(0.26 0.026 68 / 13%)` | — | Borde exterior de cápsulas claras | — |
| `--glass-highlight` | `oklch(1 0 0 / 96%)` | — | Reflejo especular superior | — |
| `--primary` | `oklch(0.515 0.185 256)` | `#0B63CE` | CTA primario | **5.8:1** con `#FFFFFF` (AA+) |
| `--primary-hover` | `oklch(0.465 0.185 256)` | `#0954B0` | Hover CTA primario | — |
| `--primary-foreground` | `oklch(0.99 0 0)` | `#FFFFFF` | Texto sobre `--primary` | — |
| `--primary-text` | `oklch(0.515 0.185 256)` | `#0B63CE` | Acentos de texto Cobalt | **5.3:1** sobre canvas |
| `--ring` | `oklch(0.555 0.185 256)` | `#1870DB` | Anillo de foco visible | — |
| `--ember` | `oklch(0.785 0.162 72)` | `#F5A524` | Firma SL2.0 | **9.2:1** con `#1A1104` (AAA) |
| `--ember-hover` | `oklch(0.735 0.162 70)` | `#E29518` | Hover botón `ember` | — |
| `--ember-foreground` | `oklch(0.18 0.03 65)` | `#1A1104` | Texto sobre `--ember` | — |
| `--ember-soft` | `oklch(0.785 0.162 72 / 16%)` | — | Fondo suave badges `Principal` | — |
| `--ember-text` | `oklch(0.505 0.135 64)` | `#9A5700` | Texto/iconos Ember en claro | **5.6:1** sobre canvas (AA+) |
| `--teal` | `oklch(0.525 0.108 178)` | `#0C7A6E` | Acento sólido `Secundario` | **5.2:1** con `#FFFFFF` (AA+) |
| `--teal-foreground` | `oklch(0.99 0 0)` | `#FFFFFF` | Texto sobre `--teal` | — |
| `--teal-soft` | `oklch(0.525 0.108 178 / 12%)` | — | Fondo suave badge `Secundario` | — |
| `--teal-text` | `oklch(0.495 0.105 178)` | `#0A6B60` | Texto/iconos Teal en claro | **5.9:1** sobre canvas (AA+) |
| `--violet` | `oklch(0.555 0.175 295)` | `#7D57CD` | Marca del hito `Terminado` en la Carta Estelar | **4.7:1** sobre canvas |
| `--violet-soft` | `oklch(0.555 0.175 295 / 12%)` | — | Fondo suave badge y filtro `Terminado` | — |
| `--violet-text` | `oklch(0.475 0.165 295)` | `#6641AD` | Texto/iconos Violet en claro | **6.6:1** sobre canvas (AA+) |
| `--destructive` | `oklch(0.535 0.200 24)` | `#CF2E35` | Destructivo sólido | **5.5:1** con `#FFFFFF` |
| `--destructive-soft` | `oklch(0.535 0.200 24 / 10%)` | — | Fondo suave destructivo / error | — |
| `--destructive-text` | `oklch(0.505 0.200 24)` | `#C4252C` | Texto de error | **5.7:1** sobre canvas (AA+) |
| `--destructive-foreground` | `oklch(0.99 0 0)` | `#FFFFFF` | Texto sobre `--destructive` | — |

### 2.3 Regla de disciplina del *Ember Gold*

- **USAR Ember en**:
  1. Anillo de progreso, reflejo de borde y badge de **Juego Principal** (`main`) en `NowPlayingCapsule`, Biblioteca y Descubrir.
  2. Botón hero **`Elige por mí`** y aura teatral de revelación en Descubrir.
  3. Botón **`¡Lo terminé!`** habilitado y trofeos/contadores de completados, incluida la **racha de semanas cumplidas** de la meta de juego (`Flame`).
- **NUNCA usar Ember en**:
  - La lente activa de la isla de navegación (eso es cristal neutro elevado `--glass-lens` + texto `--foreground`).
  - Login, controles de ventana, botones de Guardar o Unirme (eso es `--primary` Cobalt o cristal neutro).
  - Errores (usar `--destructive-soft` + `--destructive-text`).
  - Más de 1 botón sólido `ember` visible simultáneamente.

---

## 3. Materiales *Liquid Glass*, Elevación y Atmósfera

### 3.1 Cinco niveles de profundidad

| Nivel | Nombre | Material | Luz / Borde | Sombra | Uso |
| --- | --- | --- | --- | --- | --- |
| **0** | **Stage Canvas** | `bg-background` + resplandor radial contextual + micro-grano óptico (`--grain-opacity`) | Ninguno | Ninguna | Lienzo edge-to-edge de la ventana |
| **1** | **Elevated Surface** | `bg-card/80` | `1px solid var(--border)` + `inset 0 1px 0 var(--specular)` | `--elevation-sm` | Tarjetas de contenido, filas destacadas, grupos de Ajustes |
| **2** | **Liquid Glass Chrome** | `bg-glass-surface` + `backdrop-blur-2xl backdrop-saturate-180` | `1px solid var(--glass-rim)` + `inset 0 1px 0 var(--glass-highlight)` | `--elevation-glass` | Isla flotante superior, controles de utilidades y `NowPlayingCapsule` inferior |
| **3** | **Floating Modal** | `bg-glass-surface-strong` + `backdrop-blur-2xl backdrop-saturate-180` | `1px solid var(--glass-rim)` + `inset 0 1px 0 var(--glass-highlight)` | `--elevation-lg` | `SettingsDialog`, `AuthScreen`, popovers y menús |
| **4** | **Ember Spotlight** | `bg-card/90` + radial top glow Ember `12 %` | `1px solid oklch(0.785 0.162 72 / 32%)` + `inset 0 1px 0 oklch(0.95 0.08 75 / 22%)` | `--elevation-ember` | Tarjeta protagonista de Juego Principal y revelación en Descubrir |

### 3.2 *Progressive Blur Scrims* (transición sin bordes duros)

En lugar de barras sólidas con `border-b`, los bordes superior (`88px`) e inferior (`96px`) del viewport llevan capas `pointer-events-none` con `backdrop-filter: blur(...)` + `mask-image: linear-gradient(...)` y un suave degradado hacia `--background` para que el contenido al hacer scroll se disuelva con elegancia detrás de la isla y la cápsula.

### 3.3 Atmósfera contextual (el alma Steam)

- **Biblioteca / Usuarios / Perfil**: en oscuro, resplandor radial Cobalt desde el borde superior (`--stage-ambient-primary` → `--ambient-cobalt`) + pulso frío lateral (`--stage-ambient-secondary`); en claro, resplandor cálido **Daylight Ember** desde el borde superior + pulso ámbar suave lateral.
- **Descubrir**: resplandor teatral **Ember** centrado detrás del escenario (`--ambient-ember`).
- **Login (`AuthScreen`)**: atmósfera cinematográfica con `--stage-ambient-primary` arriba (Cobalt en oscuro, Daylight Ember en claro) y calidez Ember detrás de la tarjeta de cristal.
- **Grano óptico**: patrón SVG fractal ultra fino (`opacity: 0.02` en dark, `0` en light) sobre el lienzo para eliminar el banding en degradados oscuros sin coste de GPU.

---

## 4. Tipografía y Escala Editorial

- **Familia UI y Títulos (`--font-sans` / `--font-heading`)**: `'Geist Variable'`.
- **Monospace (`--font-mono`)**: atajos de teclado (`Ctrl+1`, `Ctrl+,`), versiones y metadatos técnicos.

### 4.1 Escala tipográfica (`@utility type-*`)

> Declarar siempre como `@utility type-*` en `src/index.css` (nunca `--text-*`) para evitar colisiones con `cn()` / `tailwind-merge`.

| Utilidad | Tamaño | Peso | Line-height | Tracking | Uso |
| --- | --- | --- | --- | --- | --- |
| `type-hero` | `clamp(1.875rem, 2.8vw, 2.5rem)` (30–40px) | `600` | `1.10` | `-0.032em` | Encabezado editorial principal de vista (`Biblioteca`, `Descubrir`, `Usuarios`) |
| `type-display` | `clamp(1.5rem, 2.1vw, 2rem)` (24–32px) | `600` | `1.15` | `-0.026em` | Nombre de juego protagonista en Descubrir y Login |
| `type-title` | `1.25rem` (20px) | `600` | `1.22` | `-0.02em` | Título de modales (`Ajustes`), cifras editoriales grandes |
| `type-heading` | `1.0625rem` (17px) | `600` | `1.30` | `-0.015em` | Títulos de tarjeta (`CardTitle`) y marca `SL2.0` |
| `type-subhead` | `0.9375rem` (15px) | `500` | `1.35` | `-0.01em` | Nombre de juego en filas de Biblioteca |
| `type-body` | `0.875rem` (14px) | `400` | `1.50` | `0` | Texto general, botones default, inputs |
| `type-label` | `0.8125rem` (13px) | `500` | `1.35` | `0` | Ítems de isla de navegación, etiquetas de cápsula, labels |
| `type-caption` | `0.75rem` (12px) | `400` | `1.40` | `0.005em` | Subtítulos, disclaimers legales, ayudas |
| `type-eyebrow` | `0.6875rem` (11px) | `600` | `1.20` | `0.07em` (`uppercase`) | Eyebrows de sección y estados (`JUGANDO AHORA`, `APARIENCIA`) |

### 4.2 Reglas de texto y cifras

- **`tabular-nums` obligatorio** en toda cifra dinámica.
- Usar siempre `num()` y `hours()` de `@/lib/games`.
- Máximo `font-semibold` (`600`); nunca `font-bold` / `font-extrabold`.

---

## 5. Geometría, Ventana Frameless y Arquitectura del Shell

### 5.1 Escala de radios (fijada en `@theme inline`)

| Token Tailwind | Valor | Uso |
| --- | --- | --- |
| `--radius-sm` | `6px` | Teclas `kbd`, acentos pequeños |
| `--radius-md` | `8px` | Ítems de menú, botones `xs`/`sm` |
| `--radius-lg` | `10px` | Botones `default`/`lg`, inputs, selects |
| `--radius-xl` | `14px` | Tarjetas estándar, grupos de Ajustes |
| `--radius-2xl` | `20px` | Tarjetas hero, `SettingsDialog`, `AuthScreen` |
| `--radius-3xl` | `26px` | Contenedores cinematográficos futuros |
| `--radius-4xl` | `9999px` | Isla superior, lente deslizante, `NowPlayingCapsule`, badges pill |

### 5.2 Ventana *Frameless* de Tauri (`decorations: false`)

- `src-tauri/tauri.conf.json`: ventana principal con `decorations: false`, tamaño inicial `1360×880`, mínimos `760×560`.
- Toda la banda superior (`h-16`) que rodea a la isla flotante actúa como región arrastrable (`data-tauri-drag-region`), excluyendo botones interactivos.
- Controles de ventana minimalistas (`Minimizar`, `Maximizar/Restaurar`, `Cerrar`) integrados en el extremo superior derecho dentro de una micro-cápsula de cristal (con hover rojo suave sólo en `Cerrar`).
- Permisos mínimos en `src-tauri/capabilities/default.json`: `core:window:allow-start-dragging`, `core:window:allow-minimize`, `core:window:allow-toggle-maximize`, `core:window:allow-close`, `core:window:allow-is-maximized`.

### 5.3 Arquitectura del Spatial Shell

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│  [SL2.0]             ╭───────────────────────────────────╮  [☀ ⚙ ⎋] [─ □ ✕] │
│  (drag region)       │ ◉ Perfil Biblioteca Descubrir Usu…│  (util)  (window) │
│                      ╰───────────────────────────────────╯                   │
│  ░░░░░░░░░░░░░░░░░░░ Progressive Blur Scrim (top 88px) ░░░░░░░░░░░░░░░░░░░░  │
│                                                                              │
│  LIENZO SCROLLABLE (flex-1, pt-24 pb-28, px-6 lg:px-10)                      │
│   • Biblioteca / Usuarios: max-w-5xl mx-auto                                 │
│   • Descubrir:             max-w-2xl mx-auto (centrado teatral)              │
│   • Pie discreto del lienzo: aviso legal de no afiliación                    │
│                                                                              │
│  ░░░░░░░░░░░░░░░░░░ Progressive Blur Scrim (bottom 84px) ░░░░░░░░░░░░░░░░░░  │
│                  ╭─────────────────────────────────────────────╮             │
│                  │ ◔  Portal   6.4 / 10 h   ·  ● Portal 2   ↗ │             │
│                  ╰─────────────────────────────────────────────╯             │
└──────────────────────────────────────────────────────────────────────────────┘
```

### 5.4 Atajos de teclado del Shell

- `Ctrl+1` → **Perfil**
- `Ctrl+2` → **Biblioteca**
- `Ctrl+3` → **Descubrir**
- `Ctrl+4` → **Usuarios**
- `Ctrl+,` → Abrir/cerrar **Ajustes** (`SettingsDialog`)

---

## 6. Movimiento, Física *Spring* y Accesibilidad

```css
@theme {
  --ease-out-expo: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-spring: cubic-bezier(0.34, 1.4, 0.64, 1);
}
```

| Interacción | Duración | Curva | Detalle |
| --- | --- | --- | --- |
| Lente deslizante de navegación | `280ms` | `--ease-spring` | Traslado fluido (`transform`/`width`) entre `Biblioteca`, `Descubrir` y `Usuarios` |
| Repliegue de `NowPlayingCapsule` | `260ms` | `--ease-out-expo` | Desciende `translateY(16px)` + `scale(0.96)` + `opacity: 0` al entrar a Descubrir |
| Cambio de vista en el escenario | `200ms` | `--ease-out-expo` | `opacity: 0 → 1` y `translateY(6px → 0)` |
| Hover en botones y filas | `120ms` | `ease-out` | Sin `transition-all` en listas pesadas |
| Press táctil (`active`) | `80ms` | `ease-out` | `active:translate-y-px` estándar; `active:scale-[0.985]` en botón `hero` |

- **`focus-visible` obligatorio** con `ring-2 ring-ring/65`.
- **`prefers-reduced-motion: reduce`**: desactiva desplazamientos, lentes elásticas y escalas, conservando fades instantáneos (`100ms`).

---

## 7. Catálogo de Componentes y Recetas

> Primitivas de **shadcn/ui (`base-nova` sobre `@base-ui/react`)** en `src/components/ui/`. Reglas obligatorias Base UI: usar `render` en vez de `asChild`, `nativeButton={false}` en enlaces con `Button`, y `data-icon="inline-start|end"` en iconos dentro de `Button`.

### 7.1 Componentes del Shell

1. **`BrandMark`, `BrandWordmark` & `BrandLockup`** (`src/components/brand-mark.tsx`, `src/lib/brand-pulse.ts`)
   - **«La Reliquia Origami»**: tres facetas poligonales translúcidas (**Cobalt** + **Ice Teal** + arista prismática) flotando 100 % libres sobre el lienzo (cero burbuja ni caja contenedora) a la misma altura óptica (`40px`) de la isla central, con paralaje magnético 3D al cursor y corazón adiamantado **Ember** en gravedad cero.
   - **Pliegue espacial reactivo**: las facetas cambian de figura geométrica con `--ease-spring` según la vista (`profile` en equilibrio de diamante, `library` plegada en folios, `discover` abierta como portal dejando levitar el núcleo y `users` en estrella de 8 puntas), reflejan la campaña activa (`hasMain`, `hasSecondary`), proyectan ondas poligonales sonar en `AuthScreen` y disparan ondas romboidales en hitos (`supernova` al completar juego, `lock-ember`/`lock-teal` al fijar slot, `oracle` en cada tirada del dado y `veto` al descartar).
   - **Wordmark limpio (`SL2.0`)**: texto accesible `"SL2.0"` (`sr-only`) acompañado por `SL` en Geist Semibold (`foreground`) y `2.0` en `muted-foreground tabular-nums` directo sobre el lienzo.
   - **Ecosistema nativo unificado**: gema poligonal libre en `public/favicon.svg` replicada en todo `src-tauri/icons/` (`.ico`, `.icns`, PNGs y tiles Windows).
2. **`AppShell` & `FloatingNavIsland`** (`src/components/app-shell.tsx`)
   - **Isla central**: contenedor `rounded-4xl` Nivel 2 Liquid Glass (`p-1`), con 3 ítems (`Biblioteca` con contador sutil `tabular-nums`, `Descubrir`, `Usuarios`) y una lente animada (`bg-glass-lens`) medida dinámicamente sobre el botón activo.
   - **Clúster derecho de utilidades**: píldora compacta de cristal con toggle de tema (`Sun`/`Moon`), `Ajustes` (`Settings`, abre `SettingsDialog`) y `Cerrar sesión` (`LogOut`).
   - **Controles de ventana (`WindowControls`)**: píldora minimalista en el extremo derecho para minimizar, maximizar/restaurar y cerrar la ventana frameless de Tauri (se ocultan automáticamente si no corre dentro de Tauri, p. ej. navegador puro).
3. **`NowPlayingCapsule`** (`src/components/now-playing-capsule.tsx`)
   - Flota centrada a `bottom-5` sobre el lienzo en Nivel 2 Liquid Glass (`rounded-4xl`).
   - Con **Juego Principal**: anillo circular SVG en **Ember** con progreso hacia `completedHours` (icono `Trophy` cuando se alcanza la meta), nombre truncado, horas jugadas (`6.4 / 10 h`), separador sutil y chip compacto con punto **Ice Teal** si existe juego secundario. Borde cálido `border-ember/30` y sombra con reflejo Ember suave.
   - Con sólo **Juego Secundario**: punto **Ice Teal**, nombre y horas.
   - Sin juego activo: píldora compacta invitando a descubrir (`¿Qué jugamos hoy? · Elegir`).
   - Con una **meta de juego** puesta, un tramo final tras un separador (`Target` Cobalt + `Hoy 45 min de 1 h`).
   - **Repliegue automático**: cuando `hidden` es `true` (vista `Descubrir`), transiciona fuera de pantalla sin bloquear clics (`pointer-events-none`).
4. **`SettingsDialog`** (`src/components/settings-dialog.tsx`)
   - Modal centrado de Nivel 3 Floating Modal (`rounded-2xl bg-glass-surface-strong backdrop-blur-2xl`) estilo Preferencias de macOS:
     - **Apariencia**: selector segmentado cristalino `Oscuro / Claro`.
     - **Progreso y Descubrir**: meta de horas por juego, el 100 % de su progreso (`tabular-nums`). Se guarda al confirmarla (Enter o salir del campo); si cambia qué juegos cuentan como completados, abre `GoalChangeDialog` con un interruptor por juego, todos activados.
     - **Cuenta y Privacidad**: interruptor `Compartir mi perfil` (apagado por defecto), enlace a `Aviso de privacidad` y acción `Cerrar sesión`.
     - **Acerca de SL2.0**: `Ver novedades` (abre `WhatsNewDialog` con las de todas las versiones) y aviso legal de no afiliación con Valve ni con Steam.
5. **`AuthScreen`** (`src/components/auth-screen.tsx`)
   - Escenario cinematográfico frameless (con zona arrastrable + `WindowControls` + toggle de tema arriba), resplandor dual Cobalt/Ember, `BrandMark` escultórico, tarjeta `Card glass` con doble brillo especular y estados claros (`Iniciar sesión con Steam`, `loggingIn` con callout `"Recordarme"`, `busy`, errores `destructive-soft`).
6. **`SessionToast` («La Estela de Sesión»)** (`src/components/session-toast.tsx`)
   - Aviso sin bordes al cerrar el juego principal o secundario, en su propia ventana transparente (`700×290`) centrada sobre el horizonte inferior del escritorio (`session_toast` en Rust).
   - **Sin caja rectangular**: velo atmosférico radial de alto contraste (`--wake-veil-*`) que se disuelve a transparencia pura sobre el escritorio, línea de horizonte luminosa en la base y portada 2:3 sobresaliendo sin marco con micro-tilt 3D (`useSpatialTilt`).
   - **Estela de forja**: barra de progreso **Ember** (principal) o **Ice Teal** (secundario) con lo previo atenuado y un cabezal incandescente que inyecta el tramo de la sesión en `1650ms`, desprendiendo micro-brasas al aire transparente y contando el porcentaje en vivo. Al cruzar el 100 % detona una onda romboidal Origami, barrido Foil sobre el póster, acorde en `ceremony-audio.ts`, `Trophy` y el botón `¿Lo terminaste?`.
   - Con una **meta de juego** puesta, una línea `type-caption` dice cómo van el día y la semana (`Hoy 45 min de 1 h · Semana 3 de 4`).
   - Se disuelve orgánicamente a los 8 s (15 s al llegar a la meta), salvo con el cursor encima. Con movimiento reducido omite partículas y ondas y aparece ya resuelto.
7. **`GoalToast` («El Cenit»)** (`src/components/goal-toast.tsx`)
   - Aviso al cumplir la meta del día **mientras se juega**, en su propia ventana transparente (`680×330`) centrada en el borde superior del monitor del juego (`goal_toast` en Rust). Es lo opuesto a la Estela: luz en lo más alto y en **Cobalt**, el color de la meta.
   - **La semana es la Osa Mayor**: siete estrellas con la letra de su día. Las cumplidas son destellos de cuatro puntas y las demás, puntos huecos (forma, no sólo color). Un haz baja del borde, enciende la de hoy y suelta una onda.
   - Tres versiones: `Meta de hoy cumplida`, `¡Semana cumplida!` (se traza la constelación completa y aparece la racha en **Ember**) y `¡Día extra!`.
   - Sin botones ni portada: los clics lo atraviesan. Dura 7 s (9.5 s al completar la semana) y se recoge hacia arriba. Con movimiento reducido aparece ya resuelto.

---

## 8. Blueprints de las Vistas (Evolución sobre el Spatial Shell)

- **Perfil («El Pórtico»)**: primera pestaña y experiencia de entrada *zero-scroll* (`1360×880`) con coreografía de ignición en 4 tiempos (una vez por sesión), medallón orbital Liquid Glass con dos anillos SVG de progreso (afuera el principal en Ember o, sin principal, la biblioteca completada en Cobalt; adentro el secundario en Ice Teal, sólo si hay), saludo temporal + **Editorial Metric Strip** fusionado en la misma franja con las pestañas `Tabs` (`variant="glass"`): **En curso** (escenario dual asimétrico con Principal en `Cinema Stage` 3D con anillo de horas hacia la meta, paralaje y micro-brasas Ember, Secundario satélite en Ice Teal con *Spotlight Shift* ambiental; ambos con la **Cinta Magnética de Reliquias** incrustada en su base —efecto lupa Dock, visor editorial en vivo, brillo Foil prismático en logros `< 10 %`, «Próximos objetivos» cuando el contador está en `0` y expansión a **Bóveda In-Situ** con scroll interno, filtros, modo **Espectro de Rareza** con conseguidos y porcentaje por categoría, Inspector de Reliquia y botón **Expandir**, que hace crecer la tarjeta hasta convertirla en modal— y **Vitrina de Estela** compacta de trofeos/más jugados con memoria cromática), **Meta («El Observatorio»)** (sólo en el perfil propio, con un resumen sin caja a la derecha del encabezado que la abre: escenario asimétrico con la **Osa Mayor interactiva** de la semana directamente sobre el lienzo —en coherencia con «El Cenit»—, controles flotantes compactos para ajustar la meta y alternar la campana del aviso en vivo, y la racha Ember integrada al pie; a la derecha, el **Ocular del Día** en cristal líquido con anillo radial compuesto —Principal en Ember, Secundario en Ice Teal, excedente en arco exterior— y las sesiones de ese día con su avance de campaña; abajo, la **Carta Estelar del Mes** por semanas con nodos que escalan según horas jugadas, enlaces Cobalt entre días cumplidos e hilo vertical **Ember** conectando semanas en racha), **Diario** (barra de comando `liquid-glass` con histograma Ember de calificaciones y filtros por año, «Con reseña» y «Rejugados»; dos vistas en `Tabs`: **Diario**, cada vez que terminó un juego agrupada por mes, con sello de calendario, póster 2:3 y despliegue in-situ, y al final «Sin fecha»; y **Veredictos**, muro de pósters 2:3 por calificación, del mejor al peor, con Foil desde 4.5★; los juegos de consola, que se agregan con «Agregar de consola», salen mezclados en ambas con el nombre de su consola en un `Badge` neutro, sin logotipos ni colores de marca) e **Historial** (**Rituales del Oráculo**: las acciones de una misma sesión agrupadas con su desenlace al frente y los pasos desplegables, o **Cronología** minuto a minuto; ambas con capítulos temporales y línea luminosa codificada por semántica).
- **Biblioteca**: encabezado editorial (`type-hero`) directamente sobre el lienzo + **Editorial Metric Strip** (cifras grandes `tabular-nums` con separadores finos, sin 4 cajas KPI de SaaS) + barra flotante de búsqueda/ordenación + filas limpias `GameRow` (y listo para grid de portadas 2:3 edge-to-edge).
- **Descubrir**: escenario teatral a pantalla completa centrado verticalmente con spotlight Ember (`Card spotlight`), barra de progreso y `Switch` en cápsula de cristal.
- **Usuarios**: encabezado editorial + galería limpia de miembros en tarjetas translúcidas, u onboarding centrado en `Card glass`.
- **Ajustes**: `SettingsDialog` flotante accesible desde cualquier vista con `Ctrl+,`.

---

## 9. Do's and Don'ts (Reglas Estrictas)

### Do
- Usar exclusivamente tokens semánticos (`bg-background`, `bg-glass-surface`, `text-foreground`, `text-ember-text`, `bg-teal-soft`).
- Respetar las variantes `cva` de `shadcn` y las utilidades `type-*`.
- Mantener `tabular-nums`, `gap-*`, `size-*`, `truncate`, `cn()` y reglas de Base UI (`render`, `data-icon`).
- Probar siempre Dark y Light en `1200×800` y `768×640`.

### Don't
- **Nunca volver a una sidebar fija de panel administrativo** ni a cabeceras con `border-b` duro.
- **Nunca usar colores crudos de Tailwind** (`bg-blue-500`, `bg-black/40`, `text-amber-400`) ni overrides manuales `dark:` para colores.
- **Nunca poner `z-50` manual en overlays de Base UI** (`Dialog`, `Tooltip`, `Sheet`, `Popover`).
- **Nunca mostrar más de un botón sólido `ember`** a la vez ni quitar el aviso legal de Valve/Steam.
