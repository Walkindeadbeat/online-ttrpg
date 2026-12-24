import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  addEnemy,
  bumpHp,
  getGame,
  markDeathSave,
  newRound,
  nextTurn,
  removeEnemy,
  rerollInit,
  resetTable,
  rollEnemy,
  saveCombatantNotes,
  saveGmNotes,
  setHp,
  sortRolls,
  toggleCondition,
  unlockGm,
  waitCurrent,
} from "@/lib/game.functions";
import { PRESET_CONDITIONS, copyForGrok, type DiceKind, type Snapshot } from "@/lib/game-rules";

export const Route = createFileRoute("/gm")({ component: GmPage });

type Mut = { ok: boolean; error?: string; snapshot: Snapshot; detail?: string };

function GmPage() {
  const load = useServerFn(getGame);
  const add = useServerFn(addEnemy);
  const writeHp = useServerFn(setHp);
  const bump = useServerFn(bumpHp);
  const toggle = useServerFn(toggleCondition);
  const writeNotes = useServerFn(saveCombatantNotes);
  const death = useServerFn(markDeathSave);
  const roll = useServerFn(rollEnemy);
  const sort = useServerFn(sortRolls);
  const advance = useServerFn(nextTurn);
  const wait = useServerFn(waitCurrent);
  const freshRound = useServerFn(newRound);
  const writeGm = useServerFn(saveGmNotes);
  const remove = useServerFn(removeEnemy);
  const reroll = useServerFn(rerollInit);
  const reset = useServerFn(resetTable);
  const unlock = useServerFn(unlockGm);

  const [password, setPassword] = useState("");
  const [authed, setAuthed] = useState("");
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [enemyName, setEnemyName] = useState("");
  const [enemyHp, setEnemyHp] = useState("");
  const [gmNotes, setGmNotes] = useState("");
  const notesDirty = useRef(false);
  const [copyText, setCopyText] = useState("");
  const [custom, setCustom] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const next = await load();
      setSnap(next);
      if (!notesDirty.current) setGmNotes(next.gmNotes);
      setBanner((current) => (current === "Couldn't reach the table. Still trying." ? null : current));
    } catch {
      setBanner("Couldn't reach the table. Still trying.");
    }
  }, [load]);

  useEffect(() => {
    const saved = sessionStorage.getItem("gmSession");
    if (saved) {
      setPassword(saved);
      setAuthed(saved);
    }
  }, []);

  useEffect(() => {
    if (!authed) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => window.clearInterval(timer);
  }, [authed, refresh]);

  async function run(work: Promise<Mut>) {
    setBusy(true);
    try {
      const result = await work;
      setSnap(result.snapshot);
      if (!notesDirty.current) setGmNotes(result.snapshot.gmNotes);
      setBanner(result.ok ? (result.detail ?? null) : (result.error ?? "That didn't go through."));
      return result;
    } catch {
      setBanner("Couldn't reach the table.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  if (!authed) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-paper px-4">
        <h1 className="comic-title mb-8 text-center text-6xl">An A.I. True Story</h1>
        <form
          className="comic-panel w-full max-w-md p-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (!password.trim() || checking) return;
            setChecking(true);
            void unlock({ data: { password } })
              .then((result) => {
                if (result.ok) {
                  sessionStorage.setItem("gmSession", password);
                  setAuthed(password);
                  setBanner(null);
                } else {
                  setBanner("Wrong password");
                }
              })
              .catch(() => setBanner("Couldn't reach the table."))
              .finally(() => setChecking(false));
          }}
        >
          <h2 className="comic-label mb-4 text-center text-3xl">GM LOGIN</h2>
          <input
            type="password"
            className="field mb-4 w-full"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
          <button type="submit" disabled={checking} className="tap w-full bg-info text-2xl text-white">
            {checking ? "CHECKING..." : "ENTER"}
          </button>
        </form>
        {banner && (
          <p className="comic-panel mt-4 w-full max-w-md bg-dying px-4 py-3 text-center font-bold" role="status">
            {banner}
          </p>
        )}
        <Link to="/" className="mt-6 font-bold underline">
          Player page
        </Link>
      </main>
    );
  }

  const initiative = snap?.initiative ?? [];
  const pw = authed;

  return (
    <main className="min-h-screen bg-paper px-4 py-6 md:px-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-4">
        <header className="text-center">
          <h1 className="comic-title text-5xl md:text-7xl">An A.I. True Story</h1>
          <p className="comic-label mt-1 text-2xl">GM CONTROL — Round {snap?.roundNumber ?? 1}</p>
          <Link to="/" className="text-sm font-bold underline">
            Player page
          </Link>
        </header>

        {banner && (
          <p className="comic-panel bg-turn px-4 py-3 font-bold" role="status">
            {banner}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} className="tap bg-info text-white" onClick={() => void run(sort({ data: { password: pw } }))}>
            SORT BY ROLLS
          </button>
          <button type="button" disabled={busy} className="tap bg-act text-white" onClick={() => void run(advance({ data: { password: pw } }))}>
            NEXT TURN
          </button>
          <button type="button" disabled={busy} className="tap bg-wait" onClick={() => void run(wait({ data: { password: pw } }))}>
            WAIT
          </button>
          <button type="button" disabled={busy} className="tap bg-help text-white" onClick={() => void run(freshRound({ data: { password: pw } }))}>
            NEW ROUND
          </button>
          <button
            type="button"
            className="tap bg-warn"
            onClick={() => {
              if (!snap) return;
              const text = copyForGrok(snap);
              setCopyText(text);
              void navigator.clipboard.writeText(text).then(
                () => setBanner("Copied for Grok."),
                () => setBanner("Couldn't copy. The text is shown below."),
              );
            }}
          >
            COPY FOR GROK
          </button>
        </div>

        <section className="comic-panel p-4">
          <h2 className="comic-label mb-3 text-2xl">ADD ENEMY</h2>
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(add({ data: { password: pw, name: enemyName, hp: enemyHp } })).then((result) => {
                if (result?.ok) {
                  setEnemyName("");
                  setEnemyHp("");
                }
              });
            }}
          >
            <input className="field w-full min-w-40 flex-1" placeholder="Enemy name" value={enemyName} onChange={(e) => setEnemyName(e.target.value)} />
            <input className="field w-28 text-center" placeholder="HP" inputMode="numeric" value={enemyHp} onChange={(e) => setEnemyHp(e.target.value)} />
            <button type="submit" disabled={busy} className="tap bg-hurt text-white">
              ADD ENEMY
            </button>
          </form>
          <p className="mt-2 text-sm">Type the HP Grok gives you. Blank is fine — the +/− buttons start from 0.</p>
        </section>

        <section className="comic-panel p-4">
          <h2 className="comic-label mb-4 text-3xl">INITIATIVE ORDER</h2>
          {initiative.length === 0 && <p className="text-neutral-600">No participants yet.</p>}
          <ul className="flex flex-col gap-4">
            {initiative.map((p, i) => {
              const dying = p.hp !== null && p.hp <= 0;
              return (
                <li key={p.id} className={`border-4 border-ink p-4 ${dying ? "bg-dying" : i === snap?.currentIndex ? "bg-turn" : "bg-chip"}`}>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="comic-label text-2xl">{p.name}</span>
                      {p.type === "enemy" && <span className="text-sm font-bold text-hurt">(ENEMY)</span>}
                      {p.has_acted && <span className="border-2 border-ink bg-info px-2 py-1 text-xs font-bold text-white">ACTED</span>}
                      {p.has_assisted && <span className="border-2 border-ink bg-help px-2 py-1 text-xs font-bold text-white">ASSISTED</span>}
                      {dying && <span className="border-2 border-ink bg-hurt px-2 py-1 text-xs font-bold text-white">DYING</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xl font-bold">Init: {p.roll ?? "—"}</span>
                      <button type="button" className="tap bg-wait" onClick={() => void run(reroll({ data: { password: pw, id: p.id } }))}>
                        Re-roll
                      </button>
                      {p.type === "enemy" && (
                        <button type="button" className="tap bg-hurt text-white" onClick={() => void run(remove({ data: { password: pw, id: p.id } }))}>
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mb-3 flex flex-wrap items-center gap-2 font-bold">
                    <span>HP</span>
                    <NumberBox
                      value={p.hp}
                      label={`${p.name} current HP`}
                      onCommit={(value) => void run(writeHp({ data: { password: pw, id: p.id, field: "hp", value } }))}
                    />
                    <span>/</span>
                    <NumberBox
                      value={p.maxHp}
                      label={`${p.name} max HP`}
                      onCommit={(value) => void run(writeHp({ data: { password: pw, id: p.id, field: "maxHp", value } }))}
                    />
                    {[-1, -5, -10, 1, 5, 10].map((amount) => (
                      <button
                        key={amount}
                        type="button"
                        className={`tap ${amount < 0 ? "bg-hurt text-white" : "bg-act text-white"}`}
                        onClick={() => void run(bump({ data: { password: pw, id: p.id, amount } }))}
                      >
                        {amount > 0 ? `+${amount}` : amount}
                      </button>
                    ))}
                  </div>

                  {dying && (
                    <div className="mb-3 border-4 border-ink bg-dying p-3">
                      <div className="comic-label mb-2 text-xl">DEATH SAVES — {p.name}</div>
                      <div className="flex flex-wrap gap-6 font-bold">
                        <div>
                          <div className="text-act">Successes: {p.deathSaves.successes}/3</div>
                          <div className="mt-1 flex gap-2">
                            <button type="button" className="tap bg-act text-white" onClick={() => void run(death({ data: { password: pw, id: p.id, type: "success", delta: 1 } }))}>+</button>
                            <button type="button" className="tap bg-wait" onClick={() => void run(death({ data: { password: pw, id: p.id, type: "success", delta: -1 } }))}>−</button>
                          </div>
                        </div>
                        <div>
                          <div className="text-hurt">Failures: {p.deathSaves.failures}/3</div>
                          <div className="mt-1 flex gap-2">
                            <button type="button" className="tap bg-hurt text-white" onClick={() => void run(death({ data: { password: pw, id: p.id, type: "failure", delta: 1 } }))}>+</button>
                            <button type="button" className="tap bg-wait" onClick={() => void run(death({ data: { password: pw, id: p.id, type: "failure", delta: -1 } }))}>−</button>
                          </div>
                        </div>
                      </div>
                      {p.deathSaves.failures >= 3 && <p className="mt-2 text-xl font-bold text-hurt">DEAD</p>}
                    </div>
                  )}

                  <div className="mb-3">
                    <div className="mb-1 font-bold">Conditions</div>
                    <div className="flex flex-wrap gap-1">
                      {PRESET_CONDITIONS.map((c) => {
                        const on = p.conditions.some((x) => x.toLowerCase() === c.toLowerCase());
                        return (
                          <button
                            key={c}
                            type="button"
                            className={`min-h-11 border-2 border-ink px-2 py-1 text-sm font-bold ${on ? "bg-warn" : "bg-panel"}`}
                            onClick={() => void run(toggle({ data: { password: pw, id: p.id, condition: c } }))}
                          >
                            {c}
                          </button>
                        );
                      })}
                    </div>
                    {p.conditions
                      .filter((c) => !PRESET_CONDITIONS.some((preset) => preset.toLowerCase() === c.toLowerCase()))
                      .map((c) => (
                        <button
                          key={c}
                          type="button"
                          className="mt-1 mr-1 min-h-11 border-2 border-ink bg-warn px-2 py-1 text-sm font-bold"
                          onClick={() => void run(toggle({ data: { password: pw, id: p.id, condition: c } }))}
                        >
                          {c} ×
                        </button>
                      ))}
                    <form
                      className="mt-2 flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const label = (custom[p.id] ?? "").trim();
                        if (!label) return;
                        void run(toggle({ data: { password: pw, id: p.id, condition: label } })).then((result) => {
                          if (result?.ok) setCustom((prev) => ({ ...prev, [p.id]: "" }));
                        });
                      }}
                    >
                      <input
                        className="field min-w-0 flex-1"
                        placeholder="Custom condition"
                        value={custom[p.id] ?? ""}
                        onChange={(e) => setCustom((prev) => ({ ...prev, [p.id]: e.target.value }))}
                      />
                      <button type="submit" className="tap bg-wait">
                        ADD
                      </button>
                    </form>
                  </div>

                  {p.type === "enemy" && (
                    <div className="mb-3 border-4 border-ink bg-turn p-3">
                      <div className="mb-2 font-bold">Roll for this enemy</div>
                      <div className="flex flex-wrap gap-2">
                        {(["2d6", "d20", "d20+3", "d20+5", "d20+8"] as DiceKind[]).map((kind) => (
                          <button
                            key={kind}
                            type="button"
                            className="tap bg-warn"
                            onClick={() => void run(roll({ data: { password: pw, id: p.id, kind } }))}
                          >
                            {kind}
                          </button>
                        ))}
                      </div>
                      {p.lastRoll && <p className="mt-2 text-xl font-bold">{p.lastRoll}</p>}
                    </div>
                  )}

                  <NotesBox
                    value={p.notes}
                    onCommit={(notes) => void run(writeNotes({ data: { password: pw, id: p.id, notes } }))}
                  />
                </li>
              );
            })}
          </ul>
        </section>

        <section className="comic-panel p-4">
          <h2 className="comic-label mb-3 text-2xl">GM NOTES (FOR GROK)</h2>
          <textarea
            className="field mb-3 min-h-32 w-full"
            value={gmNotes}
            placeholder="Scene notes, reminders..."
            onChange={(e) => {
              notesDirty.current = true;
              setGmNotes(e.target.value);
            }}
          />
          <button
            type="button"
            className="tap bg-wait"
            onClick={() =>
              void run(writeGm({ data: { password: pw, notes: gmNotes } })).then((result) => {
                if (result?.ok) notesDirty.current = false;
              })
            }
          >
            SAVE NOTES
          </button>
        </section>

        <section className="comic-panel p-4">
          <h2 className="comic-label mb-3 text-2xl">ACTIONS THIS ROUND</h2>
          {(snap?.actions.length ?? 0) === 0 && <p className="text-neutral-600">No actions yet.</p>}
          <ul className="flex flex-col gap-2">
            {snap?.actions.map((a, i) => (
              <li key={a.id} className="border-4 border-ink bg-chip p-3">
                <div className="comic-label text-xl">
                  {i + 1}. {a.player_name}
                </div>
                <p className="mt-1">{a.action_text}</p>
                {snap.assists
                  .filter((as) => as.action_id === a.id)
                  .map((as) => (
                    <p key={as.id} className="mt-1 text-sm font-bold text-act">
                      → {as.helper_name}: {as.help_description}
                    </p>
                  ))}
              </li>
            ))}
          </ul>
        </section>

        <section className="comic-panel p-4">
          <button
            type="button"
            className="tap w-full bg-hurt text-2xl text-white"
            onClick={() => {
              if (!confirm("Reset EVERYTHING? This cannot be undone.")) return;
              void run(reset({ data: { password: pw } })).then((result) => {
                if (result?.ok) {
                  notesDirty.current = false;
                  setGmNotes("");
                  setCopyText("");
                }
              });
            }}
          >
            RESET EVERYTHING
          </button>
        </section>

        {copyText && <pre className="comic-panel whitespace-pre-wrap p-4 text-sm">{copyText}</pre>}
      </div>
    </main>
  );
}

function NumberBox({
  value,
  label,
  onCommit,
}: {
  value: number | null;
  label: string;
  onCommit: (value: number | null) => void;
}) {
  const [text, setText] = useState(value === null ? "" : String(value));
  const [focused, setFocused] = useState(false);
  const origin = useRef(text);
  useEffect(() => {
    if (!focused) setText(value === null ? "" : String(value));
  }, [value, focused]);
  return (
    <input
      aria-label={label}
      inputMode="numeric"
      className="field w-20 text-center"
      value={text}
      onFocus={() => {
        origin.current = text;
        setFocused(true);
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        setFocused(false);
        if (text === origin.current) return;
        const trimmed = text.trim();
        if (trimmed === "") {
          onCommit(null);
          return;
        }
        const n = Number(trimmed);
        if (Number.isFinite(n)) onCommit(Math.trunc(n));
        else setText(origin.current);
      }}
    />
  );
}

function NotesBox({ value, onCommit }: { value: string; onCommit: (notes: string) => void }) {
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);
  const origin = useRef(value);
  useEffect(() => {
    if (!focused) setText(value);
  }, [value, focused]);
  return (
    <input
      className="field w-full"
      placeholder="Notes..."
      value={text}
      onFocus={() => {
        origin.current = text;
        setFocused(true);
      }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        setFocused(false);
        if (text !== origin.current) onCommit(text);
      }}
    />
  );
}
