import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { CircleUserRound, Dices, LibraryBig, LogOut, Moon, Settings, Sun, Users as UsersIcon } from "lucide-react";
import { cn } from "cn";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { BrandLockup } from "@/components/brand-mark";
import { AmbientBackdrop } from "@/components/library/ambient-backdrop";
import { WindowControls } from "@/components/window-controls";
import { num } from "@/lib/games";

export type AppView = "profile" | "library" | "discover" | "users";

type NavItemDef = {
  id: AppView;
  label: string;
  icon: typeof LibraryBig;
  shortcut: string;
  count?: number;
};

type AppShellProps = {
  view: AppView;
  onViewChange: (view: AppView) => void;
  gamesCount: number;
  hasMainPick?: boolean;
  hasSecondaryPick?: boolean;
  ambientAppId?: number | null;
  dark: boolean;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
  capsule: ReactNode;
  children: ReactNode;
};

/**
 * Restaura `scrollTop` antes de que se ejecuten los `useLayoutEffect` de las vistas hijas
 * (como la virtualización de Biblioteca), evitando cualquier parpadeo al volver a la pestaña.
 */
function ScrollRestorer({
  scrollRef,
  view,
  libraryScrollTopRef,
}: {
  scrollRef: RefObject<HTMLDivElement | null>;
  view: AppView;
  libraryScrollTopRef: RefObject<number>;
}) {
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = view === "library" ? libraryScrollTopRef.current : 0;
  }, [libraryScrollTopRef, scrollRef, view]);

  return null;
}

/**
 * Spatial Stage Shell de SL2.0 (v2.0 Liquid Cobalt & Ember):
 * lienzo edge-to-edge con atmósfera nocturna Steam, isla de navegación flotante con lente deslizante,
 * progressive blur scrims, controles de ventana frameless y cápsula dinámica inferior.
 */
export function AppShell({
  view,
  onViewChange,
  gamesCount,
  hasMainPick = false,
  hasSecondaryPick = false,
  ambientAppId,
  dark,
  onToggleTheme,
  onOpenSettings,
  onLogout,
  capsule,
  children,
}: AppShellProps) {
  const navItems: NavItemDef[] = [
    { id: "profile", label: "Perfil", icon: CircleUserRound, shortcut: "Ctrl+1" },
    { id: "library", label: "Biblioteca", icon: LibraryBig, shortcut: "Ctrl+2", count: gamesCount },
    { id: "discover", label: "Descubrir", icon: Dices, shortcut: "Ctrl+3" },
    { id: "users", label: "Usuarios", icon: UsersIcon, shortcut: "Ctrl+4" },
  ];

  // Medición de la lente deslizante elástica sobre el ítem activo de la isla flotante.
  const buttonRefs = useRef<Record<AppView, HTMLButtonElement | null>>({
    profile: null,
    library: null,
    discover: null,
    users: null,
  });
  const [lens, setLens] = useState<{ left: number; width: number }>({ left: 0, width: 0 });

  const measureLens = useCallback(() => {
    const el = buttonRefs.current[view];
    if (!el) return;
    setLens({ left: el.offsetLeft, width: el.offsetWidth });
  }, [view]);

  useLayoutEffect(() => {
    measureLens();
  }, [measureLens, gamesCount]);

  useEffect(() => {
    const el = buttonRefs.current[view];
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measureLens);
    ro.observe(el);
    window.addEventListener("resize", measureLens);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measureLens);
    };
  }, [view, measureLens]);

  // Conserva la posición de scroll de Biblioteca al cambiar a Descubrir o Usuarios y volver.
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const libraryScrollTopRef = useRef(0);
  const viewRef = useRef<AppView>(view);
  viewRef.current = view;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      if (viewRef.current === "library") {
        libraryScrollTopRef.current = el.scrollTop;
      }
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);

  // Atajos de teclado de consola/escritorio: Ctrl+1…4 en el orden de la isla y Ctrl+,.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const target = (["profile", "library", "discover", "users"] as const)[Number(e.key) - 1];
      if (target) {
        e.preventDefault();
        onViewChange(target);
      } else if (e.key === ",") {
        e.preventDefault();
        onOpenSettings();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onViewChange, onOpenSettings]);

  const iconBtnClass =
    "inline-flex size-7 items-center justify-center rounded-4xl text-muted-foreground transition-colors duration-120 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65";

  return (
    <div className="isolate relative h-screen w-screen overflow-hidden bg-background text-foreground">
      {/* Atmósfera fija detrás del lienzo scrollable (Cobalt en oscuro, Daylight Ember en claro) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(62% 320px at 50% -4%, var(--stage-ambient-primary), transparent 72%), radial-gradient(40% 260px at 14% 12%, var(--stage-ambient-secondary), transparent 75%)",
        }}
      />
      {/* Aura teatral Ember que respira en Descubrir */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 transition-opacity duration-500 ease-out",
          view === "discover" ? "opacity-100" : "opacity-0",
        )}
        style={{
          background:
            "radial-gradient(50% 340px at 50% 22%, var(--ambient-ember), transparent 74%)",
        }}
      />
      {/* Atmósfera dinámica reactiva (library_hero.jpg desenfocado en Perfil, Biblioteca y Descubrir) */}
      <AmbientBackdrop appid={ambientAppId} visible={view === "profile" || view === "library" || view === "discover"} />
      {/* Micro-grano óptico en Dark para evitar banding sobre superficies oscuras */}
      <div aria-hidden="true" className="stage-grain pointer-events-none absolute inset-0" />

      {/* Progressive blur scrims (sin bordes duros cortando la ventana) */}
      <div aria-hidden="true" className="progressive-blur-top pointer-events-none absolute inset-x-0 top-0 z-10 h-22" />
      <div
        aria-hidden="true"
        className="progressive-blur-bottom pointer-events-none absolute inset-x-0 bottom-0 z-10 h-24"
      />

      {/* Banda superior flotante + región arrastrable de ventana frameless */}
      <header
        data-tauri-drag-region
        className="absolute inset-x-0 top-0 z-20 grid h-16 grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 md:px-6"
      >
        {/* Izquierda: Reliquia Origami flotando desnuda sobre el lienzo a la misma altura (40px) de la fila */}
        <div data-tauri-drag-region className="flex items-center select-none">
          <BrandLockup
            view={view}
            hasMain={hasMainPick}
            hasSecondary={hasSecondaryPick}
            onActivate={() => {
              if (view !== "profile") onViewChange("profile");
            }}
          />
        </div>

        {/* Centro: Floating Liquid Glass Navigation Island con lente deslizante */}
        <nav
          aria-label="Navegación principal"
          className="relative flex items-center rounded-4xl liquid-glass p-1"
        >
          {lens.width > 0 && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1 bottom-1 left-0 rounded-4xl bg-glass-lens [box-shadow:var(--elevation-lens)] transition-[transform,width] duration-280 ease-[var(--ease-spring)]"
              style={{
                width: `${lens.width}px`,
                transform: `translateX(${lens.left}px)`,
              }}
            />
          )}
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  buttonRefs.current[item.id] = el;
                }}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => onViewChange(item.id)}
                className={cn(
                  "relative z-1 inline-flex h-8 items-center gap-2 rounded-4xl px-3.5 type-label transition-colors duration-140 outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/65",
                  item.id === "discover" && "group/nav-discover",
                  active
                    ? cn("font-medium text-foreground", lens.width === 0 && "bg-glass-lens")
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon
                  className={cn(
                    "size-4 shrink-0",
                    item.id === "discover" && "nav-dice-icon",
                    active ? "text-primary-text" : "text-muted-foreground",
                  )}
                />
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span
                    className={cn(
                      "hidden type-caption tabular-nums sm:inline",
                      active ? "text-muted-foreground" : "text-subtle-foreground",
                    )}
                  >
                    {num(item.count)}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Derecha: clúster de utilidades Liquid Glass + controles frameless */}
        <div data-tauri-drag-region className="flex items-center justify-end gap-2">
          <div className="flex items-center gap-0.5 rounded-4xl liquid-glass p-1">
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label={dark ? "Modo claro" : "Modo oscuro"}
                    onClick={onToggleTheme}
                    className={iconBtnClass}
                  />
                }
              >
                {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
              </TooltipTrigger>
              <TooltipContent side="bottom">{dark ? "Modo claro" : "Modo oscuro"}</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label="Ajustes"
                    onClick={onOpenSettings}
                    className={iconBtnClass}
                  />
                }
              >
                <Settings className="size-4" />
              </TooltipTrigger>
              <TooltipContent side="bottom">Ajustes (Ctrl+,)</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    aria-label="Cerrar sesión"
                    onClick={onLogout}
                    className={iconBtnClass}
                  />
                }
              >
                <LogOut className="size-4" />
              </TooltipTrigger>
              <TooltipContent side="bottom">Cerrar sesión</TooltipContent>
            </Tooltip>
          </div>

          <WindowControls />
        </div>
      </header>

      {/* Lienzo scrollable edge-to-edge */}
      <div ref={scrollRef} data-scroll-container className="relative h-full w-full overflow-y-auto">
        <main
          className={cn(
            "relative mx-auto w-full px-6 lg:px-10",
            view === "profile" ? "max-w-5xl pt-20 pb-22" : "pt-24 pb-28",
            view === "discover" && "max-w-4xl",
            view === "library" && "max-w-6xl",
            view === "users" && "max-w-5xl",
          )}
        >
          <ScrollRestorer scrollRef={scrollRef} view={view} libraryScrollTopRef={libraryScrollTopRef} />
          {children}

          {/* Los términos de la Steam Web API piden que no parezca que Valve respalda la app. */}
          <p className={cn("text-center type-caption text-subtle-foreground", view === "profile" ? "mt-6" : "mt-14")}>
            SL2.0 no está afiliada con Valve ni con Steam.
          </p>
        </main>
      </div>

      {/* Cápsula dinámica inferior Jugando ahora */}
      {capsule}
    </div>
  );
}
