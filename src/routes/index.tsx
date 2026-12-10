import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useState } from "react";
import { assistTurn, getGame, passTurn, rollInitiative, submitAction, waitTurn } from "@/lib/game.functions";
import { sameName, type Snapshot } from "@/lib/game-rules";

export const Route = createFileRoute("/")({ component: PlayerPage });

function PlayerPage() {
  const load = useServerFn(getGame);
  const roll = useServerFn(rollInitiative);
  const act = useServerFn(submitAction);
  const wait = useServerFn(waitTurn);
  const assist = useServerFn(assistTurn);
  const pass = useServerFn(passTurn);

  const [playerName, setPlayerName] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [ready, setReady] = useState(false);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [actionText, setActionText] = useState("");
  const [helpText, setHelpText] = useState("");
  const [dice, setDice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setSnap(await load());
      setBanner((current) => (current === "Couldn't reach the table. Still trying." ? null : current));
    } catch {
      setBanner("Couldn't reach the table. Still trying.");
    }
  }, [load]);

  useEffect(() => {
    const saved = localStorage.getItem("playerName");
    if (saved) setPlayerName(saved);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!playerName) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => window.clearInterval(timer);
  }, [playerName, refresh]);

  const join = () => {
    const name = nameInput.trim();
    if (!name) return;
    setPlayerName(name);
    localStorage.setItem("playerName", name);
  };

  const leave = () => {
    localStorage.removeItem("playerName");
    setPlayerName("");
    setNameInput("");
    setSnap(null);
  };

  async function run<T extends { ok: boolean; error?: string; snapshot: Snapshot }>(work: Promise<T>) {
    setBusy(true);
    try {
      const result = await work;
      setSnap(result.snapshot);
      setBanner(result.ok ? null : (result.error ?? "That didn't go through."));
      return result.ok;
    } catch {
      setBanner("Couldn't reach the table.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return <main className="min-h-screen bg-paper" />;

  if (!playerName) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-paper px-4">
        <h1 className="comic-title mb-8 text-center text-6xl md:text-7xl">An A.I. True Story</h1>
        <form
          className="comic-panel w-full max-w-md p-6"
          onSubmit={(e) => {
            e.preventDefault();
            join();
          }}
        >
          <h2 className="comic-label mb-4 text-center text-3xl">Join Session</h2>
          <input
            className="field mb-4 w-full"
            placeholder="Character name"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            autoComplete="nickname"
          />
          <button type="submit" className="tap w-full bg-info text-xl text-white">
            JOIN!
          </button>
        </form>
        <Link to="/gm" className="mt-6 text-sm font-bold underline">
          GM page
        </Link>
      </main>
    );
  }

  const initiative = snap?.initiative ?? [];
  const current = snap ? initiative[snap.currentIndex] : undefined;
  const me = initiative.find((p) => sameName(p.name, playerName));
  const isMyTurn = Boolean(current && current.type === "player" && sameName(current.name, playerName));
  const spent = Boolean(me?.has_acted || me?.has_assisted);
  const actions = snap?.actions ?? [];
  const assists = snap?.assists ?? [];

  return (
    <main className="min-h-screen bg-paper px-4 py-6">
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <h1 className="comic-title text-center text-5xl md:text-6xl">An A.I. True Story</h1>

        <section className="comic-panel flex items-start justify-between gap-3 p-4">
          <div>
            <div className="text-sm font-bold">Playing as</div>
            <div className="comic-label text-2xl">{playerName}</div>
            <button type="button" onClick={leave} className="mt-1 text-sm font-bold underline">
              Not you? Leave
            </button>
          </div>
          <div className="text-right">
            <div className="text-sm font-bold">Round {snap?.roundNumber ?? 1}</div>
            <div className="text-lg font-bold">
              Current:{" "}
              <span className={isMyTurn ? "text-act" : "text-hurt"}>{current?.name ?? "—"}</span>
            </div>
          </div>
        </section>

        {banner && (
          <p className="comic-panel bg-dying px-4 py-3 font-bold" role="status">
            {banner}
          </p>
        )}

        {isMyTurn && !spent && (
          <p className="comic-panel bg-act px-4 py-3 text-center text-xl text-white comic-label">
            IT IS YOUR TURN — ACT OR WAIT!
          </p>
        )}

        <section className="comic-panel p-4">
          <h2 className="comic-label mb-3 text-2xl">Initiative Order</h2>
          {initiative.length === 0 ? (
            <p className="text-neutral-600">No one has rolled yet.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {initiative.map((p, i) => {
                const dying = p.hp !== null && p.hp <= 0;
                return (
                  <li
                    key={p.id}
                    className={`border-4 border-ink p-3 ${dying ? "bg-dying" : i === snap?.currentIndex ? "bg-turn" : "bg-chip"}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="comic-label text-lg">{p.name}</span>
                        {p.type === "enemy" && <span className="text-xs font-bold text-hurt">(ENEMY)</span>}
                        {p.has_acted && <Tag>ACTED</Tag>}
                        {p.has_assisted && <Tag tone="help">ASSISTED</Tag>}
                        {dying && <Tag tone="hurt">DYING</Tag>}
                      </div>
                      <span className="font-bold">{p.roll ?? "—"}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-2 text-sm font-bold">
                      {(p.hp !== null || p.maxHp !== null) && (
                        <span>
                          HP: {p.hp ?? "?"} / {p.maxHp ?? "?"}
                        </span>
                      )}
                      {p.conditions.length > 0 && <span className="text-hurt">{p.conditions.join(", ")}</span>}
                    </div>
                    {dying && (
                      <p className="mt-1 text-sm font-bold">
                        <span className="text-act">Successes: {p.deathSaves.successes}/3</span>
                        <span className="mx-2">·</span>
                        <span className="text-hurt">Failures: {p.deathSaves.failures}/3</span>
                        {p.deathSaves.failures >= 3 && <span className="ml-2 text-hurt">DEAD</span>}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="comic-panel flex flex-wrap items-center gap-2 p-4">
          <button type="button" className="tap bg-warn" onClick={() => setDice(rollLocal2d6())}>
            2d6
          </button>
          <button type="button" className="tap bg-warn" onClick={() => setDice(`d20: ${1 + Math.floor(Math.random() * 20)}`)}>
            d20
          </button>
          <button
            type="button"
            className="tap bg-help text-white"
            onClick={() => setBanner("Fate token used. Grok tracks the count.")}
          >
            Fate Token
          </button>
          {dice && <span className="text-xl font-bold">{dice}</span>}
        </section>

        {!me?.roll && (
          <button
            type="button"
            disabled={busy}
            className="tap w-full bg-info text-2xl text-white"
            onClick={() => void run(roll({ data: { name: playerName } }))}
          >
            ROLL INITIATIVE!
          </button>
        )}

        {isMyTurn && !spent && (
          <section className="comic-panel flex flex-col gap-3 p-4">
            <label className="comic-label text-xl" htmlFor="action">
              Your Action
            </label>
            <textarea
              id="action"
              className="field min-h-28 w-full"
              value={actionText}
              onChange={(e) => setActionText(e.target.value)}
              placeholder="What do you do?"
            />
            <div className="flex gap-3">
              <button
                type="button"
                disabled={busy}
                className="tap flex-1 bg-act text-xl text-white"
                onClick={() =>
                  void run(act({ data: { name: playerName, text: actionText } })).then((ok) => {
                    if (ok) setActionText("");
                  })
                }
              >
                SUBMIT
              </button>
              <button
                type="button"
                disabled={busy}
                className="tap flex-1 bg-wait text-xl"
                onClick={() => void run(wait({ data: { name: playerName } }))}
              >
                WAIT
              </button>
            </div>
          </section>
        )}

        {isMyTurn && spent && (
          <section className="comic-panel flex flex-col gap-3 p-4">
            <p className="text-center font-bold">Action is in. Others can assist, then pass the turn.</p>
            <button
              type="button"
              disabled={busy}
              className="tap w-full bg-act text-xl text-white"
              onClick={() => void run(pass({ data: { name: playerName } }))}
            >
              PASS THE TURN
            </button>
          </section>
        )}

        {!isMyTurn && spent && (
          <p className="comic-panel px-4 py-3 text-center font-bold">You already used your turn this round.</p>
        )}

        {!isMyTurn && current?.type === "enemy" && (
          <p className="comic-panel px-4 py-3 text-center font-bold">
            Enemy turn: <span className="text-hurt">{current.name}</span>. Grok runs this one.
          </p>
        )}

        {!isMyTurn && current?.type === "player" && !spent && (
          <section className="comic-panel p-4">
            <p className="mb-3 text-center font-bold">
              Current turn: <span className="text-hurt">{current.name}</span>
            </p>
            {actions.some((a) => sameName(a.player_name, current.name)) ? (
              <>
                <textarea
                  className="field mb-3 min-h-20 w-full"
                  placeholder="How are you helping? (required)"
                  value={helpText}
                  onChange={(e) => setHelpText(e.target.value)}
                />
                <button
                  type="button"
                  disabled={busy}
                  className="tap w-full bg-help text-xl text-white"
                  onClick={() =>
                    void run(assist({ data: { name: playerName, text: helpText } })).then((ok) => {
                      if (ok) setHelpText("");
                    })
                  }
                >
                  ASSIST {current.name.toUpperCase()}
                </button>
              </>
            ) : (
              <p className="text-center font-bold">Wait until they submit an action, then you can assist.</p>
            )}
          </section>
        )}

        <section className="comic-panel p-4">
          <h2 className="comic-label mb-3 text-2xl">Actions this Round</h2>
          {actions.length === 0 && <p className="text-neutral-600">No actions yet.</p>}
          <ul className="flex flex-col gap-2">
            {actions.map((action) => (
              <li key={action.id} className="border-4 border-ink bg-chip p-3">
                <div className="comic-label text-lg">{action.player_name}</div>
                <p className="mt-1">{action.action_text}</p>
                {assists
                  .filter((a) => a.action_id === action.id)
                  .map((a) => (
                    <p key={a.id} className="mt-1 text-sm font-bold text-act">
                      → {a.helper_name}: {a.help_description}
                    </p>
                  ))}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}

function Tag({ children, tone = "info" }: { children: string; tone?: "info" | "help" | "hurt" }) {
  const toneClass = tone === "help" ? "bg-help" : tone === "hurt" ? "bg-hurt" : "bg-info";
  return <span className={`border-2 border-ink px-2 py-0.5 text-xs font-bold text-white ${toneClass}`}>{children}</span>;
}

function rollLocal2d6() {
  const a = 1 + Math.floor(Math.random() * 6);
  const b = 1 + Math.floor(Math.random() * 6);
  return `${a} + ${b} = ${a + b}`;
}
