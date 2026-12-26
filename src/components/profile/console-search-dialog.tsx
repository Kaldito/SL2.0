import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { invoke } from "@tauri-apps/api/core";
import { cn } from "cn";
import { ChevronLeft, ChevronRight, CornerDownLeft, HelpCircle, Search, X } from "lucide-react";
import { PosterArtwork } from "@/components/library/game-artwork";
import { ConsoleBadge, ConsoleLogo } from "@/components/profile/console-brand";
import { Button } from "@/components/ui/button";
import { useSpatialTilt } from "@/hooks/use-spatial-tilt";
import { type Console, consoleGame, type ConsoleMatch, CONSOLES } from "@/lib/console";
import type { Game } from "@/lib/games";

const CONSOLE_KEYS = Object.keys(CONSOLES) as Console[];

const CONSOLE_GLOW_X: Record<Console, string> = {
  ps5: "34%",
  xbox: "50%",
  switch2: "66%",
};

const INFO_NOTE =
  "SL2.0 está pensada para usarse con Steam, pero aquí también puedes registrar los juegos de consola que son importantes para ti. Elige dónde lo jugaste y búscalo; también salen los de generaciones anteriores.";

function coverflowSlotStyle(offset: number, reducedMotion: boolean) {
  const abs = Math.abs(offset);
  const sign = Math.sign(offset);

  if (abs === 0) {
    return {
      transform: "translate3d(0, 0, 0) scale(1)",
      opacity: 1,
      zIndex: 30,
    };
  }

  const stepMultiplier = abs === 1 ? 1 : abs === 2 ? 1.82 : 2.46;
  const y = abs === 1 ? 4 : abs === 2 ? 10 : 14;
  const z = abs === 1 ? -70 : abs === 2 ? -135 : -190;
  const rotY = reducedMotion ? 0 : -sign * (abs === 1 ? 14 : abs === 2 ? 22 : 26);
  const scale = abs === 1 ? 0.84 : abs === 2 ? 0.7 : 0.58;
  const opacity = abs === 1 ? 0.72 : abs === 2 ? 0.36 : 0.14;

  return {
    transform: `translate3d(calc(${sign * stepMultiplier} * var(--cf-step)), ${y}px, ${z}px) rotateY(${rotY}deg) scale(${scale})`,
    opacity,
    zIndex: 30 - abs * 8,
  };
}

function FocusedPosterCard({
  game,
  onConfirm,
}: {
  game: Game;
  onConfirm: () => void;
}) {
  const cardRef = useRef<HTMLButtonElement | null>(null);
  const { onPointerEnter, onPointerMove, onPointerLeave } = useSpatialTilt(cardRef, {
    maxTiltX: 9,
    maxTiltY: 11,
  });

  return (
    <button
      ref={cardRef}
      type="button"
      onClick={onConfirm}
      onPointerEnter={onPointerEnter}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      aria-label={`Registrar ${game.name} en mi Diario`}
      data-console={game.console?.console}
      className="console-archive-hero group relative h-[234px] w-[156px] cursor-pointer overflow-hidden rounded-2xl bg-poster-surface text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/75 sm:h-[264px] sm:w-[176px]"
    >
      <PosterArtwork appid={game.appid} name={game.name} />
      <div
        aria-hidden="true"
        className="console-archive-glare pointer-events-none absolute -inset-1/2"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-glass-highlight/60"
      />
    </button>
  );
}

/**
 * «El Escenario de Archivo»: modal frameless en tres planos flotantes (cápsula de búsqueda + lente de consola,
 * coverflow 3D sutil de carátulas 2:3 y ficha editorial flotante) para buscar juegos de consola en IGDB.
 */
export function ConsoleSearchDialog({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (game: Game) => void;
}) {
  const [console, setConsole] = useState<Console>("ps5");
  const [query, setQuery] = useState("");
  // Con la consola en la que se buscó: al cambiarla, los de la anterior ya no valen.
  const [found, setFound] = useState<{ console: Console; q: string; matches: ConsoleMatch[] }>();
  const [error, setError] = useState<string>();
  const [activeIndex, setActiveIndex] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const wheelLockRef = useRef(0);

  // Medición de la lente deslizante elástica sobre la consola activa.
  const consoleBtnRefs = useRef<Record<Console, HTMLButtonElement | null>>({
    ps5: null,
    xbox: null,
    switch2: null,
  });
  const [lens, setLens] = useState<{ left: number; width: number }>({ left: 0, width: 0 });

  const measureLens = useCallback(() => {
    const el = consoleBtnRefs.current[console];
    if (!el) return;
    setLens({ left: el.offsetLeft, width: el.offsetWidth });
  }, [console]);

  useLayoutEffect(() => {
    if (!open) return;
    measureLens();
  }, [open, measureLens]);

  useEffect(() => {
    if (!open) return;
    const el = consoleBtnRefs.current[console];
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measureLens);
    ro.observe(el);
    window.addEventListener("resize", measureLens);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measureLens);
    };
  }, [open, console, measureLens]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const q = query.trim();
  const searchable = q.length > 1;

  useEffect(() => {
    if (!open || !searchable) {
      setFound(undefined);
      setError(undefined);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      invoke<ConsoleMatch[] | null>("search_console", { console, query: q }).then(
        (matches) => {
          if (!live) return;
          setFound({ console, q, matches: matches ?? [] });
          setError(undefined);
        },
        (e) => {
          if (!live) return;
          setFound(undefined);
          setError(String(e));
        },
      );
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [open, searchable, console, q]);

  const matches = found?.console === console ? found.matches : undefined;

  const items = useMemo(
    () =>
      (matches ?? []).map(({ year, ...match }) => ({
        year,
        game: consoleGame({ ...match, console }),
      })),
    [matches, console],
  );

  // Al cambiar los resultados o la consola, vuelve a centrar la primera portada.
  useEffect(() => {
    setActiveIndex(0);
  }, [found, console]);

  const safeIndex = items.length ? Math.min(activeIndex, items.length - 1) : 0;
  const activeItem = items[safeIndex];
  const loading = searchable && !matches && !error;
  const otherConsoles = CONSOLE_KEYS.filter((c) => c !== console);

  function close() {
    setQuery("");
    setActiveIndex(0);
    onClose();
  }

  function confirmGame(game: Game) {
    close();
    onSelect(game);
  }

  function stepIndex(delta: number) {
    if (!items.length) return;
    setActiveIndex((prev) => Math.max(0, Math.min(items.length - 1, prev + delta)));
  }

  function onInputKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" && items.length) {
      e.preventDefault();
      stageRef.current?.focus();
      // Mientras llegan los de lo que acaba de escribir se siguen viendo los anteriores: Enter no debe elegir uno.
    } else if (e.key === "Enter" && activeItem && found?.q === q) {
      e.preventDefault();
      confirmGame(activeItem.game);
    }
  }

  function onStageKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (!items.length) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      stepIndex(1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepIndex(-1);
    } else if (e.key === "Enter" && activeItem) {
      e.preventDefault();
      confirmGame(activeItem.game);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      inputRef.current?.focus();
    }
  }

  function onStageWheel(e: ReactWheelEvent<HTMLDivElement>) {
    if (items.length <= 1) return;
    const primaryDelta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(primaryDelta) < 8) return;
    const now = performance.now();
    if (now - wheelLockRef.current < 130) return;
    wheelLockRef.current = now;
    stepIndex(primaryDelta > 0 ? 1 : -1);
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => !next && close()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 isolate bg-background/72 backdrop-blur-2xl transition-opacity duration-200 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />

        <DialogPrimitive.Popup
          initialFocus={inputRef}
          className="fixed top-1/2 left-1/2 flex max-h-[calc(100dvh-2rem)] w-[min(calc(100%-2rem),56rem)] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-5 outline-none duration-200 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 sm:gap-6"
        >
          <DialogPrimitive.Title className="sr-only">Agregar un juego de consola</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">{INFO_NOTE}</DialogPrimitive.Description>

          {/* Reflector atmosférico que acompaña y muta con el color de la consola activa */}
          <div
            aria-hidden="true"
            data-console={console}
            className="pointer-events-none fixed inset-0 -z-10 transition-[background] duration-300 ease-[var(--ease-out-expo)]"
            style={{
              background: `radial-gradient(48% 38% at ${CONSOLE_GLOW_X[console]} 46%, var(--c-glow), transparent 72%)`,
            }}
          />

          {/* PLANO SUPERIOR: Eyebrow + Popover (?) + Cerrar */}
          <div className="flex w-full max-w-2xl items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-2">
              <span className="type-eyebrow text-muted-foreground">
                Archivo de consola · También generaciones anteriores
              </span>
              <PopoverPrimitive.Root>
                <PopoverPrimitive.Trigger
                  aria-label="Acerca de los juegos de consola"
                  className="inline-flex size-5 cursor-pointer items-center justify-center rounded-4xl text-subtle-foreground transition-colors duration-120 hover:bg-accent/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
                >
                  <HelpCircle className="size-3.5" />
                </PopoverPrimitive.Trigger>
                <PopoverPrimitive.Portal>
                  <PopoverPrimitive.Positioner side="bottom" align="start" sideOffset={8} className="isolate">
                    <PopoverPrimitive.Popup className="max-w-xs rounded-2xl liquid-glass-strong p-4 type-caption leading-relaxed text-muted-foreground outline-none duration-150 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95">
                      <p className="mb-1 type-label text-foreground">Juegos fuera de Steam</p>
                      <p>{INFO_NOTE}</p>
                    </PopoverPrimitive.Popup>
                  </PopoverPrimitive.Positioner>
                </PopoverPrimitive.Portal>
              </PopoverPrimitive.Root>
            </div>

            <DialogPrimitive.Close
              aria-label="Cerrar"
              className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-4xl liquid-glass text-muted-foreground transition-colors duration-120 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
            >
              <X className="size-4" />
            </DialogPrimitive.Close>
          </div>

          {/* CÁPSULA DE COMANDO UNIFICADA: Buscador + Lente deslizante de Consola */}
          <div className="flex w-full max-w-2xl flex-col gap-1.5 rounded-2xl liquid-glass-strong p-1.5 sm:flex-row sm:items-center sm:rounded-4xl">
            <div className="relative flex min-w-0 flex-1 items-center">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 size-4 text-subtle-foreground"
              />
              <input
                ref={inputRef}
                type="search"
                aria-label="Buscar juego de consola"
                value={query}
                maxLength={100}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onInputKeyDown}
                placeholder="Buscar título en el archivo…"
                className="h-10 w-full bg-transparent pr-8 pl-10 type-subhead text-foreground placeholder:text-subtle-foreground outline-none [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Limpiar búsqueda"
                  onClick={() => {
                    setQuery("");
                    inputRef.current?.focus();
                  }}
                  className="absolute right-2 inline-flex size-6 cursor-pointer items-center justify-center rounded-4xl text-subtle-foreground transition-colors duration-120 hover:bg-accent/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>

            <div aria-hidden="true" className="hidden h-6 w-px shrink-0 bg-border sm:block" />

            <div
              role="radiogroup"
              aria-label="Consola"
              className="relative flex shrink-0 items-center justify-between gap-1 rounded-4xl bg-muted/65 p-0.5 sm:justify-start"
            >
              {lens.width > 0 && (
                <span
                  aria-hidden="true"
                  data-console={console}
                  className="console-active-lens pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded-4xl motion-reduce:transition-none"
                  style={{
                    width: `${lens.width}px`,
                    transform: `translate3d(${lens.left}px, 0, 0)`,
                  }}
                />
              )}
              {CONSOLE_KEYS.map((c) => {
                const active = console === c;
                return (
                  <button
                    key={c}
                    ref={(el) => {
                      consoleBtnRefs.current[c] = el;
                    }}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-console={c}
                    data-active={active}
                    onClick={() => setConsole(c)}
                    className="console-pill-btn inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-4xl px-3 py-1.5 type-caption font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65 sm:flex-initial"
                  >
                    <ConsoleLogo console={c} className="console-pill-logo size-3.5" />
                    <span>{CONSOLES[c]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* PLANO CENTRAL: Escenario Coverflow 3D o Siluetas en Reposo */}
          <div className="relative flex h-[284px] w-full items-center justify-center sm:h-[312px]">
            {error ? (
              <div
                role="alert"
                className="max-w-md rounded-2xl border border-destructive/25 bg-destructive-soft px-5 py-3.5 text-center type-body text-destructive-text backdrop-blur-xl"
              >
                {error}
              </div>
            ) : items.length > 0 ? (
              <>
                <div
                  ref={stageRef}
                  tabIndex={0}
                  role="listbox"
                  aria-label="Resultados"
                  onKeyDown={onStageKeyDown}
                  onWheel={onStageWheel}
                  className="console-archive-track relative flex h-full w-full items-center justify-center overflow-hidden outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:rounded-3xl"
                >
                  {items.map(({ game }, index) => {
                    const offset = index - safeIndex;
                    if (Math.abs(offset) > 3) return null;
                    const style = coverflowSlotStyle(offset, reducedMotion);
                    const isCenter = offset === 0;

                    return (
                      <div
                        key={game.appid}
                        role="option"
                        aria-selected={isCenter}
                        className="console-archive-slot absolute flex items-center justify-center"
                        style={style}
                      >
                        {isCenter ? (
                          <FocusedPosterCard game={game} onConfirm={() => confirmGame(game)} />
                        ) : (
                          <button
                            type="button"
                            tabIndex={-1}
                            aria-label={`Enfocar ${game.name}`}
                            onClick={() => setActiveIndex(index)}
                            className="relative h-[234px] w-[156px] cursor-pointer overflow-hidden rounded-2xl border border-glass-rim/70 bg-poster-surface [box-shadow:var(--poster-shadow)] transition-opacity duration-160 hover:opacity-95 outline-none sm:h-[264px] sm:w-[176px]"
                          >
                            <PosterArtwork appid={game.appid} name={game.name} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {items.length > 1 && (
                  <>
                    <button
                      type="button"
                      aria-label="Resultado anterior"
                      disabled={safeIndex === 0}
                      onClick={() => stepIndex(-1)}
                      className="absolute left-1 inline-flex size-9 cursor-pointer items-center justify-center rounded-4xl liquid-glass text-foreground transition-[opacity,transform] duration-150 hover:scale-105 disabled:pointer-events-none disabled:opacity-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65 sm:left-3"
                    >
                      <ChevronLeft className="size-4" />
                    </button>
                    <button
                      type="button"
                      aria-label="Resultado siguiente"
                      disabled={safeIndex === items.length - 1}
                      onClick={() => stepIndex(1)}
                      className="absolute right-1 inline-flex size-9 cursor-pointer items-center justify-center rounded-4xl liquid-glass text-foreground transition-[opacity,transform] duration-150 hover:scale-105 disabled:pointer-events-none disabled:opacity-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65 sm:right-3"
                    >
                      <ChevronRight className="size-4" />
                    </button>
                  </>
                )}
              </>
            ) : searchable && matches && matches.length === 0 ? (
              /* Rescate entre consolas cuando no hay coincidencias */
              <div role="status" className="flex flex-col items-center gap-5 text-center">
                <div
                  aria-hidden="true"
                  data-console={console}
                  className="flex h-36 w-24 items-center justify-center rounded-2xl liquid-glass opacity-75"
                  style={{ borderColor: "var(--c-border)" }}
                >
                  <ConsoleLogo console={console} className="size-8" />
                </div>
                <div className="flex flex-col items-center gap-1.5">
                  <p className="type-heading text-foreground">Sin coincidencias en {CONSOLES[console]}</p>
                  <p className="type-caption text-muted-foreground">
                    ¿Lo jugaste en otra plataforma? Prueba «{q}» en:
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {otherConsoles.map((other) => (
                    <button
                      key={other}
                      type="button"
                      data-console={other}
                      onClick={() => setConsole(other)}
                      className="console-badge console-badge-interactive inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-4xl border px-3.5 type-label active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
                    >
                      <ConsoleLogo console={other} className="size-3.5" />
                      <span>Buscar en {CONSOLES[other]}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              /* Siluetas en reposo / buscando con el emblema luminoso de la consola activa */
              <div role="status" className="flex flex-col items-center gap-6">
                <div
                  aria-hidden="true"
                  data-console={console}
                  className="relative flex h-[210px] w-[320px] items-center justify-center"
                >
                  <div
                    className={cn(
                      "absolute h-[176px] w-[118px] -translate-x-24 translate-y-2 -rotate-8 overflow-hidden rounded-2xl liquid-glass opacity-40 motion-reduce:rotate-0",
                      loading && "console-archive-scan",
                    )}
                  />
                  <div
                    className={cn(
                      "absolute h-[176px] w-[118px] translate-x-24 translate-y-2 rotate-8 overflow-hidden rounded-2xl liquid-glass opacity-40 motion-reduce:rotate-0",
                      loading && "console-archive-scan",
                    )}
                  />
                  <div
                    className={cn(
                      "relative flex h-[204px] w-[136px] items-center justify-center overflow-hidden rounded-2xl liquid-glass-strong opacity-90 transition-[border-color,box-shadow] duration-260 ease-[var(--ease-out-expo)]",
                      loading && "console-archive-scan",
                    )}
                    style={{
                      borderColor: "var(--c-border)",
                      boxShadow: "0 16px 38px var(--c-glow), inset 0 1px 0 var(--glass-highlight)",
                    }}
                  >
                    <span
                      className="transition-[color,filter] duration-260 ease-[var(--ease-out-expo)]"
                      style={{ color: "var(--c-text)", filter: "drop-shadow(0 0 14px var(--c-glow))" }}
                    >
                      <ConsoleLogo console={console} className="size-9" />
                    </span>
                  </div>
                </div>
                <p className="type-caption text-muted-foreground">
                  {loading
                    ? `Buscando en ${CONSOLES[console]}…`
                    : "Escribe el nombre de un juego para explorar el archivo."}
                </p>
              </div>
            )}
          </div>

          {/* PLANO INFERIOR: Ficha editorial flotante de la portada enfocada */}
          <div className="flex min-h-[104px] w-full max-w-xl flex-col items-center justify-start gap-3 text-center">
            {activeItem && (
              <>
                <div className="flex flex-col items-center gap-1.5" aria-live="polite">
                  <h3 className="line-clamp-1 type-title text-foreground sm:type-display">
                    {activeItem.game.name}
                  </h3>
                  <div className="flex items-center justify-center gap-2">
                    {activeItem.year && (
                      <span className="type-caption text-muted-foreground tabular-nums">{activeItem.year}</span>
                    )}
                    <ConsoleBadge console={console} size="sm" />
                    {items.length > 1 && (
                      <span className="type-caption text-subtle-foreground tabular-nums">
                        {safeIndex + 1} / {items.length}
                      </span>
                    )}
                  </div>
                </div>

                <Button
                  type="button"
                  size="lg"
                  onClick={() => confirmGame(activeItem.game)}
                  className="rounded-4xl px-5"
                >
                  Registrar en mi Diario
                  <CornerDownLeft data-icon="inline-end" />
                </Button>
              </>
            )}
          </div>

          <p className="type-caption text-subtle-foreground">Datos y portadas de IGDB.com</p>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
