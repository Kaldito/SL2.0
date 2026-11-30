import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Flame, Trophy, UserRound } from "lucide-react";
import { cn } from "cn";
import { PosterArtwork } from "@/components/library/game-artwork";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Action } from "@/Discover";
import { type Game, hours, num } from "@/lib/games";
import { type Pick, resolveSlot, type Slot } from "@/lib/picks";

type Profile = { name: string; avatar: string };

type LoggedAction = { action: Action; appid: number | null; created_at: number };

/** Cómo se lee cada acción del historial, antes del nombre del juego. `null`: no es de Descubrir y no se muestra. */
const ACTION_TEXT: Record<Action, string | null> = {
  suggest: "El Oráculo te sugirió",
  skip: "Tiraste otra vez y dejaste pasar",
  play_main: "Elegiste como principal",
  play_secondary: "Elegiste como secundario",
  ban: "Descartaste para siempre",
  complete: "Marcaste como completado",
  change: "Cambiaste de juego y soltaste",
  drop: "Dejaste de jugar",
  want_secondary: "Pediste un juego secundario",
  only_uncompleted_on: "Activaste «sólo sin completar»",
  only_uncompleted_off: "Desactivaste «sólo sin completar»",
  library_main: null,
  library_secondary: null,
};

type ProfileProps = {
  games: Game[];
  picks: Pick[] | null | undefined;
  completedHours: number;
};

/** Juego en curso con sus horas y el % hacia las horas con las que se puede marcar como completado. */
function SlotCard({ slot, game, completedHours }: { slot: Slot; game: Game; completedHours: number }) {
  const isMain = slot === "main";
  const label = isMain ? "Principal" : "Secundario";
  const targetMinutes = completedHours * 60;
  const progress = targetMinutes > 0 ? Math.min(100, Math.round((game.playtime / targetMinutes) * 100)) : 100;

  return (
    <Card role="group" aria-label={label} className={cn("flex-row items-center gap-5 p-5", isMain ? "liquid-glass-ember" : "liquid-glass-teal")}>
      <div className="aspect-[2/3] w-20 shrink-0 overflow-hidden rounded-xl [box-shadow:var(--poster-shadow)]">
        <PosterArtwork appid={game.appid} name={game.name} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isMain ? "ember" : "teal"}>
            {isMain ? <Flame data-icon="inline-start" /> : <span className="size-1.5 rounded-4xl bg-teal" aria-hidden="true" />}
            {label}
          </Badge>
          {progress === 100 && (
            <Badge variant="completed">
              <Trophy data-icon="inline-start" />
              Listo para trofeo
            </Badge>
          )}
        </div>
        <h2 className="truncate type-title text-foreground">{game.name}</h2>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 type-caption tabular-nums">
            <span className="text-muted-foreground">
              {hours(game.playtime)} / {num(completedHours)} h
            </span>
            <span className={cn("font-medium", isMain ? "text-ember-text" : "text-teal-text")}>{progress} %</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-4xl bg-muted">
            <div className={cn("h-full rounded-4xl", isMain ? "bg-ember" : "bg-teal")} style={{ width: `${progress}%` }} />
          </div>
        </div>
      </div>
    </Card>
  );
}

/** Lo que hizo el usuario en Descubrir, de lo más reciente a lo más viejo. `null`: no se ha unido al servidor. */
function History({ games, actions }: { games: Game[]; actions: LoggedAction[] | null | undefined }) {
  if (actions === undefined) return <p className="type-body text-muted-foreground">Cargando historial…</p>;
  if (actions === null) {
    return <p className="type-body text-muted-foreground">Únete en Usuarios para guardar tu historial de Descubrir.</p>;
  }
  const shown = actions.filter((a) => ACTION_TEXT[a.action]);
  if (!shown.length) return <p className="type-body text-muted-foreground">Todavía no has tirado el dado en Descubrir.</p>;

  return (
    <Card className="liquid-glass gap-0 p-2">
      <ol aria-label="Historial de Descubrir">
        {shown.map((a, i) => (
          <li key={i} className="flex items-baseline justify-between gap-4 rounded-xl px-3 py-2.5">
            <span className="min-w-0 type-body text-foreground">
              {ACTION_TEXT[a.action]}
              {a.appid !== null && (
                <strong className="font-medium"> {games.find((g) => g.appid === a.appid)?.name ?? `App ${a.appid}`}</strong>
              )}
            </span>
            <time
              dateTime={new Date(a.created_at * 1000).toISOString()}
              className="shrink-0 type-caption text-muted-foreground tabular-nums"
            >
              {new Date(a.created_at * 1000).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" })}
            </time>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** La cuenta de Steam con sesión, los juegos que está jugando y su historial de Descubrir. */
export function Profile({ games, picks, completedHours }: ProfileProps) {
  const [profile, setProfile] = useState<Profile>();
  const [error, setError] = useState<string>();
  const [actions, setActions] = useState<LoggedAction[] | null>();
  const main = resolveSlot(games, picks, "main");
  const secondary = resolveSlot(games, picks, "secondary");

  useEffect(() => {
    invoke<Profile>("get_profile").then(setProfile, (e) => setError(String(e)));
    invoke<LoggedAction[] | null>("get_actions").then(setActions, (e) => {
      setActions([]);
      setError(String(e));
    });
  }, []);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8">
      <header className="flex items-center gap-5">
        {profile ? (
          <img src={profile.avatar} alt="" className="size-24 shrink-0 rounded-4xl [box-shadow:var(--poster-shadow)]" />
        ) : (
          <span className="inline-flex size-24 shrink-0 items-center justify-center rounded-4xl bg-muted text-muted-foreground">
            <UserRound className="size-10" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0">
          <p className="type-eyebrow text-muted-foreground">Perfil</p>
          <h1 className="truncate type-hero text-foreground">{profile?.name ?? "Tu cuenta"}</h1>
          {error && (
            <p role="alert" className="type-caption text-destructive-text">
              {error}
            </p>
          )}
        </div>
      </header>

      <Tabs defaultValue="playing" className="gap-5">
        <TabsList>
          <TabsTrigger value="playing">En curso</TabsTrigger>
          <TabsTrigger value="history">Historial</TabsTrigger>
        </TabsList>
        <TabsContent value="playing" className="flex flex-col gap-8">
          {main ? (
            <SlotCard slot="main" game={main} completedHours={completedHours} />
          ) : (
            <p className="type-body text-muted-foreground">Todavía no tienes un juego principal. Elige uno en Descubrir.</p>
          )}
          {secondary && <SlotCard slot="secondary" game={secondary} completedHours={completedHours} />}
        </TabsContent>
        <TabsContent value="history">
          <History games={games} actions={actions} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
