import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { cn } from "cn";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { dayOf, type FinishedWhen, shortDay } from "@/lib/picks";

/** Un radio nativo en forma de cápsula; va dentro de un `role="radiogroup"`. */
export function PillRadio({
  name,
  checked,
  onSelect,
  children,
}: {
  name: string;
  checked: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <label
      className={cn(
        "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-4xl border px-2.5 text-[0.8125rem] transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/65",
        checked
          ? "border-border-strong bg-accent text-foreground"
          : "border-border bg-card/60 text-muted-foreground hover:bg-accent",
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onSelect} className="sr-only" />
      {children}
    </label>
  );
}

const OPTIONS = [
  ["today", "Hoy"],
  ["date", "Otra fecha"],
  ["unknown", "No lo recuerdo"],
] as const;

const MONTHS_FULL = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
] as const;

const MONTHS_SHORT = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"] as const;
const WEEKDAYS = ["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"] as const;

function parseIsoDay(iso: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const d = new Date(year, month, day);
  if (d.getFullYear() !== year || d.getMonth() !== month || d.getDate() !== day) return null;
  return { year, month, day };
}

function toIsoDay(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function formatReadableDay(iso: string) {
  const p = parseIsoDay(iso);
  if (!p) return null;
  return `${p.day} ${MONTHS_SHORT[p.month].toLowerCase()} ${p.year}`;
}

/**
 * Selector de fecha Liquid Glass en español (lunes a domingo) con salto rápido de mes/año
 * e input directo `AAAA-MM-DD`.
 */
function GlassDatePicker({
  value,
  maxIso,
  onChange,
}: {
  value: string;
  maxIso: string;
  onChange: (nextIso: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [pickingYm, setPickingYm] = useState(false);

  const today = useMemo(() => parseIsoDay(maxIso) ?? { year: 2026, month: 0, day: 1 }, [maxIso]);
  const parsed = useMemo(() => parseIsoDay(value), [value]);
  const isInvalid = Boolean(value) && (!parsed || value > maxIso);
  const readable = !isInvalid && value ? formatReadableDay(value) : null;

  const [viewYear, setViewYear] = useState(() => parsed?.year ?? today.year);
  const [viewMonth, setViewMonth] = useState(() => parsed?.month ?? today.month);
  // Lo que se está escribiendo en el año: a medias todavía no es uno que se pueda mostrar.
  const [yearDraft, setYearDraft] = useState<string>();

  // Sincroniza el mes visible con la fecha escrita cada vez que se abre el calendario.
  useEffect(() => {
    if (!open) {
      setPickingYm(false);
      setYearDraft(undefined);
      return;
    }
    if (parsed && value <= maxIso) {
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    } else {
      setViewYear(today.year);
      setViewMonth(today.month);
    }
  }, [open, parsed, value, maxIso, today.year, today.month]);

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startOffset = (first.getDay() + 6) % 7; // Lunes = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();

    const list: Array<{ iso: string; day: number; inMonth: boolean; disabled: boolean }> = [];

    for (let i = startOffset - 1; i >= 0; i -= 1) {
      const d = prevMonthDays - i;
      const prevDate = new Date(viewYear, viewMonth - 1, d);
      const iso = toIsoDay(prevDate.getFullYear(), prevDate.getMonth(), prevDate.getDate());
      list.push({ iso, day: d, inMonth: false, disabled: iso > maxIso });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = toIsoDay(viewYear, viewMonth, d);
      list.push({ iso, day: d, inMonth: true, disabled: iso > maxIso });
    }
    const remaining = (7 - (list.length % 7)) % 7;
    for (let d = 1; d <= remaining; d += 1) {
      const nextDate = new Date(viewYear, viewMonth + 1, d);
      const iso = toIsoDay(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate());
      list.push({ iso, day: d, inMonth: false, disabled: iso > maxIso });
    }
    return list;
  }, [viewYear, viewMonth, maxIso]);

  const canGoNextMonth = viewYear < today.year || (viewYear === today.year && viewMonth < today.month);

  function shiftMonth(delta: number) {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  }

  function pickDay(iso: string) {
    onChange(iso);
    setOpen(false);
  }

  return (
    <div className="flex items-center gap-2">
      <div
        className={cn(
          "flex h-9 items-center gap-1.5 rounded-xl border bg-background/65 pl-3 pr-1 transition-colors focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/65",
          isInvalid ? "border-destructive" : "border-input",
        )}
      >
        <input
          type="text"
          inputMode="numeric"
          aria-label="Fecha en que lo terminaste"
          aria-invalid={isInvalid}
          placeholder="AAAA-MM-DD"
          maxLength={10}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-[96px] bg-transparent type-body text-foreground placeholder:text-subtle-foreground tabular-nums outline-none"
        />

        {readable && (
          <span className="hidden rounded-4xl bg-secondary/80 px-2 py-0.5 type-caption text-muted-foreground tabular-nums sm:inline">
            {readable}
          </span>
        )}

        <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
          <PopoverPrimitive.Trigger
            aria-label="Abrir calendario"
            className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors duration-120 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
          >
            <CalendarDays className="size-4" />
          </PopoverPrimitive.Trigger>
          <PopoverPrimitive.Portal>
            <PopoverPrimitive.Positioner side="bottom" align="end" sideOffset={8} className="isolate">
              <PopoverPrimitive.Popup className="w-[292px] rounded-2xl liquid-glass-strong p-3.5 text-popover-foreground outline-none duration-150 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95">
                {/* Cabecera del calendario */}
                <div className="mb-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setPickingYm((prev) => !prev)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 type-label text-foreground transition-colors duration-120 hover:bg-accent/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
                  >
                    <span className="tabular-nums">
                      {MONTHS_FULL[viewMonth]} {viewYear}
                    </span>
                    <ChevronDown
                      className={cn(
                        "size-3.5 text-muted-foreground transition-transform duration-150",
                        pickingYm && "rotate-180",
                      )}
                    />
                  </button>

                  {!pickingYm && (
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        aria-label="Mes anterior"
                        onClick={() => shiftMonth(-1)}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors duration-120 hover:bg-accent/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
                      >
                        <ChevronLeft className="size-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Mes siguiente"
                        disabled={!canGoNextMonth}
                        onClick={() => shiftMonth(1)}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors duration-120 hover:bg-accent/70 hover:text-foreground disabled:pointer-events-none disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
                      >
                        <ChevronRight className="size-4" />
                      </button>
                    </div>
                  )}
                </div>

                {pickingYm ? (
                  /* Salto rápido de año y mes (ideal para juegos de años anteriores) */
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card/60 px-2 py-1">
                      <button
                        type="button"
                        aria-label="Año anterior"
                        onClick={() => setViewYear((y) => Math.max(1970, y - 1))}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground"
                      >
                        <ChevronLeft className="size-4" />
                      </button>
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label="Año"
                        maxLength={4}
                        value={yearDraft ?? viewYear}
                        onBlur={() => setYearDraft(undefined)}
                        onChange={(e) => {
                          const text = e.target.value.replace(/\D/g, "");
                          setYearDraft(text);
                          const y = Number(text);
                          if (y >= 1970 && y <= today.year) {
                            setViewYear(y);
                            if (y === today.year && viewMonth > today.month) setViewMonth(today.month);
                          }
                        }}
                        className="w-20 bg-transparent text-center type-label text-foreground tabular-nums outline-none"
                      />
                      <button
                        type="button"
                        aria-label="Año siguiente"
                        disabled={viewYear >= today.year}
                        onClick={() => {
                          const nextY = Math.min(today.year, viewYear + 1);
                          setViewYear(nextY);
                          if (nextY === today.year && viewMonth > today.month) setViewMonth(today.month);
                        }}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
                      >
                        <ChevronRight className="size-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {MONTHS_SHORT.map((label, monthIndex) => {
                        const futureMonth = viewYear > today.year || (viewYear === today.year && monthIndex > today.month);
                        const selectedMonth = monthIndex === viewMonth;
                        return (
                          <button
                            key={label}
                            type="button"
                            disabled={futureMonth}
                            onClick={() => {
                              setViewMonth(monthIndex);
                              setPickingYm(false);
                            }}
                            className={cn(
                              "h-8 cursor-pointer rounded-lg type-caption font-medium transition-colors duration-120 disabled:pointer-events-none disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65",
                              selectedMonth
                                ? "bg-primary text-primary-foreground"
                                : "bg-card/60 text-foreground hover:bg-accent/80",
                            )}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  /* Cuadrícula mensual lunes a domingo */
                  <>
                    <div className="mb-1.5 grid grid-cols-7 text-center">
                      {WEEKDAYS.map((wd) => (
                        <span key={wd} className="py-1 type-eyebrow text-subtle-foreground">
                          {wd}
                        </span>
                      ))}
                    </div>

                    <div className="grid grid-cols-7 gap-0.5">
                      {cells.map((cell) => {
                        const isSelected = cell.iso === value;
                        const isToday = cell.iso === maxIso;
                        return (
                          <button
                            key={cell.iso}
                            type="button"
                            disabled={cell.disabled}
                            onClick={() => pickDay(cell.iso)}
                            className={cn(
                              "flex h-8 w-full cursor-pointer items-center justify-center rounded-lg type-caption tabular-nums transition-colors duration-120 disabled:pointer-events-none disabled:opacity-25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65",
                              isSelected
                                ? "bg-primary font-medium text-primary-foreground shadow-sm"
                                : cell.inMonth
                                  ? "text-foreground hover:bg-accent/80"
                                  : "text-subtle-foreground/75 hover:bg-accent/60 hover:text-muted-foreground",
                              isToday && !isSelected && "ring-1 ring-inset ring-primary-text/60 text-primary-text",
                            )}
                          >
                            {cell.day}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}

                {/* Pie de acciones rápidas en español */}
                <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onChange("");
                      setOpen(false);
                    }}
                    className="cursor-pointer rounded-md px-2 py-1 type-caption text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
                  >
                    Limpiar
                  </button>
                  <button
                    type="button"
                    onClick={() => pickDay(maxIso)}
                    className="cursor-pointer rounded-md px-2 py-1 type-caption font-medium text-primary-text transition-colors hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/65"
                  >
                    Hoy
                  </button>
                </div>
              </PopoverPrimitive.Popup>
            </PopoverPrimitive.Positioner>
          </PopoverPrimitive.Portal>
        </PopoverPrimitive.Root>
      </div>
    </div>
  );
}

/** «¿Cuándo lo terminaste?». Con `lastPlayed` (segundos Unix, de Steam), «Otra fecha» empieza en ese día. */
export function FinishedDateField({
  value,
  onChange,
  lastPlayed,
}: {
  value: FinishedWhen;
  onChange: (value: FinishedWhen) => void;
  lastPlayed?: number | null;
}) {
  const id = useId();
  const suggested = lastPlayed ? dayOf(lastPlayed) : "";
  const maxIso = dayOf(Date.now() / 1000);

  // Lente deslizante elástica sobre la opción activa.
  const optionRefs = useRef<Record<FinishedWhen["when"], HTMLLabelElement | null>>({
    today: null,
    date: null,
    unknown: null,
  });
  const [lens, setLens] = useState<{ left: number; width: number }>({ left: 0, width: 0 });

  const measureLens = useCallback(() => {
    const el = optionRefs.current[value.when];
    if (!el) return;
    setLens({ left: el.offsetLeft, width: el.offsetWidth });
  }, [value.when]);

  useLayoutEffect(() => {
    measureLens();
  }, [measureLens]);

  useEffect(() => {
    const el = optionRefs.current[value.when];
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measureLens);
    ro.observe(el);
    window.addEventListener("resize", measureLens);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measureLens);
    };
  }, [value.when, measureLens]);

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-card/55 px-3.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span id={id} className="type-label text-foreground">
          ¿Cuándo lo terminaste?
        </span>
        <div
          role="radiogroup"
          aria-labelledby={id}
          className="relative inline-flex items-center gap-0.5 rounded-4xl bg-muted/70 p-0.5"
        >
          {lens.width > 0 && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded-4xl bg-glass-lens [box-shadow:var(--elevation-lens)] transition-[transform,width] duration-280 ease-[var(--ease-spring)] motion-reduce:transition-none"
              style={{
                width: `${lens.width}px`,
                transform: `translate3d(${lens.left}px, 0, 0)`,
              }}
            />
          )}
          {OPTIONS.map(([when, label]) => {
            const active = value.when === when;
            return (
              <label
                key={when}
                ref={(el) => {
                  optionRefs.current[when] = el;
                }}
                className={cn(
                  "relative inline-flex h-7 cursor-pointer items-center rounded-4xl px-2.5 type-caption font-medium whitespace-nowrap transition-colors duration-120 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/65",
                  active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <input
                  type="radio"
                  name={id}
                  checked={active}
                  onChange={() => onChange({ when, day: value.day || suggested })}
                  className="sr-only"
                />
                {label}
              </label>
            );
          })}
        </div>
      </div>

      {value.when === "date" && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <span className="type-caption text-muted-foreground tabular-nums">
            {lastPlayed
              ? `Según Steam, lo jugaste por última vez el ${shortDay(lastPlayed)}.`
              : "Escribe AAAA-MM-DD o elige en el calendario."}
          </span>
          <GlassDatePicker
            value={value.day}
            maxIso={maxIso}
            onChange={(day) => onChange({ when: "date", day })}
          />
        </div>
      )}

      {value.when === "unknown" && (
        <p className="type-caption text-muted-foreground">
          Quedará en «Sin fecha» de tu Diario; puedes ponérsela después.
        </p>
      )}
    </div>
  );
}
