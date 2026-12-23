import { useState, type CSSProperties } from "react";
import { Trophy } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { type Game, num } from "@/lib/games";
import { shortDay } from "@/lib/picks";

/** Como los manda `get_achievements`: los conseguidos del más reciente al más viejo y luego los pendientes. */
export type Achievement = {
  id: string;
  name: string;
  /** Vacía si es un logro oculto sin conseguir. */
  description: string;
  icon: string;
  percent: number;
  unlocked: boolean;
  unlocked_at: number | null;
};

/** Por appid; `null` si no se pudieron cargar. */
export type AchievementsByGame = Record<number, Achievement[] | null>;

type Tone = "ember" | "teal";

/** Cuántos iconos se ven de cada grupo antes de desplegarlo. */
const VISIBLE = 29;

const describe = (a: Achievement) => a.description || (a.unlocked ? "" : "Logro oculto");

/** La línea «8/104 logros» con su barra, dentro de las tarjetas de En curso. */
export function AchievementsLine({ achievements, tone }: { achievements?: Achievement[] | null; tone: Tone }) {
  if (!achievements?.length) return null;
  const unlocked = achievements.filter((a) => a.unlocked).length;
  return (
    <div className="flex items-center gap-2 type-caption text-muted-foreground tabular-nums">
      <Trophy className={cn("size-3.5 shrink-0", tone === "ember" ? "text-ember-text" : "text-teal-text")} aria-hidden="true" />
      <span className="shrink-0">
        {unlocked}/{achievements.length} logros
      </span>
      <ProgressBar value={unlocked / achievements.length} tone={tone} className="h-1 max-w-32" />
    </div>
  );
}

function ProgressBar({ value, tone, className }: { value: number; tone: Tone; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("w-full overflow-hidden rounded-4xl bg-muted/90", className)}>
      <div
        className={cn("profile-bar-fill h-full rounded-4xl", tone === "ember" ? "bg-ember" : "bg-teal")}
        style={{ width: `${value * 100}%` }}
      />
    </div>
  );
}

function AchievementIcon({ achievement: a }: { achievement: Achievement }) {
  const detail = describe(a);
  const rarity = `Lo tiene el ${num(a.percent)} % de los jugadores`;
  const date = a.unlocked_at ? shortDay(a.unlocked_at) : undefined;
  return (
    <li>
      <Tooltip>
        <TooltipTrigger
          render={<span role="img" tabIndex={0} />}
          aria-label={[a.name, detail, date, rarity].filter(Boolean).join(". ")}
          className="block size-12 overflow-hidden rounded-lg border border-glass-rim bg-muted transition-[scale,border-color] duration-160 ease-[var(--ease-out-expo)] hover:scale-110 hover:border-border-strong focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:outline-none"
        >
          {/* Hay juegos cuyo icono pendiente también viene a color. */}
          <img
            src={a.icon}
            alt=""
            loading="lazy"
            decoding="async"
            className={cn("size-full object-cover", !a.unlocked && "grayscale")}
          />
        </TooltipTrigger>
        <TooltipContent className="flex-col items-start gap-0.5 py-2">
          <span className="font-medium">{a.name}</span>
          {detail && <span className="text-muted-foreground">{detail}</span>}
          <span className="text-subtle-foreground tabular-nums">{[date, rarity].filter(Boolean).join(" · ")}</span>
        </TooltipContent>
      </Tooltip>
    </li>
  );
}

function IconGroup({ title, items }: { title: string; items: Achievement[] }) {
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  const hidden = items.length - VISIBLE;
  return (
    <section className="space-y-2.5">
      <div className="flex h-6 items-center justify-between gap-3">
        <h4 className="type-label text-muted-foreground tabular-nums">
          {title} · {items.length}
        </h4>
        {open && hidden > 0 && (
          <Button variant="ghost" size="xs" onClick={() => setOpen(false)}>
            Ver menos
          </Button>
        )}
      </div>
      <ul aria-label={title} className="flex flex-wrap gap-2">
        {(open ? items : items.slice(0, VISIBLE)).map((a) => (
          <AchievementIcon key={a.id} achievement={a} />
        ))}
        {!open && hidden > 0 && (
          <li>
            <Button
              variant="outline"
              aria-label={`Ver ${hidden} más: ${title.toLowerCase()}`}
              onClick={() => setOpen(true)}
              className="size-12 rounded-lg px-0 tabular-nums"
            >
              +{hidden}
            </Button>
          </li>
        )}
      </ul>
    </section>
  );
}

function GameAchievements({ achievements, tone }: { achievements: Achievement[]; tone: Tone }) {
  const unlocked = achievements.filter((a) => a.unlocked);
  const latest = unlocked[0];
  const ratio = unlocked.length / achievements.length;
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <p className="flex items-baseline justify-between gap-3 type-body text-muted-foreground tabular-nums">
          <span>
            <span className="font-medium text-foreground">{unlocked.length}</span> de {achievements.length} conseguidos
          </span>
          <span className={cn("font-medium", tone === "ember" ? "text-ember-text" : "text-teal-text")}>
            {num(ratio * 100)} %
          </span>
        </p>
        <ProgressBar value={ratio} tone={tone} className="h-2" />
      </div>

      {latest && (
        <div className="flex items-center gap-4">
          <img
            src={latest.icon}
            alt=""
            className={cn("size-16 shrink-0 rounded-xl border", tone === "ember" ? "border-ember/55" : "border-teal/55")}
          />
          <div className="min-w-0">
            <p className="type-caption text-subtle-foreground">
              {latest.unlocked_at ? `Último logro · ${shortDay(latest.unlocked_at)}` : "Logro conseguido"}
            </p>
            <p className="truncate type-subhead text-foreground">{latest.name}</p>
            <p className="type-body text-muted-foreground">{latest.description}</p>
          </div>
        </div>
      )}

      <IconGroup title="Conseguidos" items={unlocked} />
      <IconGroup title="Por conseguir" items={achievements.filter((a) => !a.unlocked)} />
    </div>
  );
}

/** Los logros del principal y del secundario. No aparece si ninguno tiene. */
export function AchievementsPanel({
  main,
  secondary,
  achievements,
}: {
  main?: Game;
  secondary?: Game;
  achievements: AchievementsByGame;
}) {
  const slots = [
    { game: main, tone: "ember" as const },
    { game: secondary, tone: "teal" as const },
  ].flatMap(({ game, tone }) => {
    const list = game && achievements[game.appid];
    // Sin cargar (`undefined`) o sin logros (`[]`) no hay nada que mostrar; `null` es un error y sí se dice.
    return game && list !== undefined && list?.length !== 0 ? [{ game, tone, list }] : [];
  });
  const [selected, setSelected] = useState<number>();
  if (!slots.length) return null;
  const current = slots.find((s) => s.game.appid === selected) ?? slots[0];

  return (
    <Card
      variant="glass"
      role="group"
      aria-label="Logros"
      style={{ "--stage-delay": "330ms" } as CSSProperties}
      className="profile-stage-enter rounded-3xl p-6"
    >
      <Tabs value={current.game.appid} onValueChange={setSelected} className="gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="flex min-w-0 items-center gap-2 type-eyebrow text-muted-foreground">
            <Trophy
              className={cn("size-3.5 shrink-0", current.tone === "ember" ? "text-ember-text" : "text-teal-text")}
              aria-hidden="true"
            />
            Logros
          </h3>
          {slots.length > 1 ? (
            <TabsList variant="glass" aria-label="Juego" className="max-w-full">
              {slots.map(({ game }) => (
                <TabsTrigger key={game.appid} value={game.appid} className="min-w-0">
                  <span className="max-w-44 truncate">{game.name}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          ) : (
            <span className="truncate type-label text-foreground">{current.game.name}</span>
          )}
        </div>
        {slots.map(({ game, tone, list }) => {
          const content = list ? (
            <GameAchievements key={game.appid} achievements={list} tone={tone} />
          ) : (
            <p role="alert" className="type-body text-destructive-text">
              No se pudieron cargar los logros de {game.name}.
            </p>
          );
          // Con un solo juego no hay pestañas que etiqueten el panel.
          return slots.length > 1 ? (
            <TabsContent key={game.appid} value={game.appid}>
              {content}
            </TabsContent>
          ) : (
            <div key={game.appid}>{content}</div>
          );
        })}
      </Tabs>
    </Card>
  );
}
