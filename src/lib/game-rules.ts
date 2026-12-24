export type DeathSaves = { successes: number; failures: number };

export type Participant = {
  id: string;
  name: string;
  type: "player" | "enemy";
  roll: number | null;
  has_acted: boolean;
  has_assisted: boolean;
  hp: number | null;
  maxHp: number | null;
  conditions: string[];
  notes: string;
  deathSaves: DeathSaves;
  lastRoll?: string;
};

export type ActionRow = {
  id: number;
  round_number: number;
  player_name: string;
  action_text: string;
  created_at: string;
};

export type AssistRow = {
  id: number;
  round_number: number;
  action_id: number;
  helper_name: string;
  help_description: string;
  created_at: string;
};

export type GameState = {
  roundNumber: number;
  currentIndex: number;
  initiative: Participant[];
  gmNotes: string;
  version: number;
};

export type Snapshot = GameState & {
  actions: ActionRow[];
  assists: AssistRow[];
};

export const PRESET_CONDITIONS = [
  "On Fire",
  "Bleeding",
  "Crashed",
  "Pinned",
  "Wanted",
  "Stunned",
  "Prone",
  "Blinded",
  "Frightened",
  "Grappled",
  "Restrained",
  "Poisoned",
  "Unconscious",
  "Bloodied",
  "Concentrating",
  "Charmed",
  "Deafened",
  "Incapacitated",
  "Paralyzed",
  "Petrified",
  "Invisible",
];

function clamp03(n: unknown): number {
  const v = typeof n === "number" && Number.isFinite(n) ? Math.trunc(n) : 0;
  return Math.max(0, Math.min(3, v));
}

export function normalizeParticipant(raw: Partial<Participant> & { name?: string }): Participant {
  const death = raw.deathSaves;
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : crypto.randomUUID(),
    name: typeof raw.name === "string" ? raw.name : "Unknown",
    type: raw.type === "enemy" ? "enemy" : "player",
    roll: typeof raw.roll === "number" && Number.isFinite(raw.roll) ? raw.roll : null,
    has_acted: Boolean(raw.has_acted),
    has_assisted: Boolean(raw.has_assisted),
    hp: typeof raw.hp === "number" && Number.isFinite(raw.hp) ? raw.hp : null,
    maxHp: typeof raw.maxHp === "number" && Number.isFinite(raw.maxHp) ? raw.maxHp : null,
    conditions: Array.isArray(raw.conditions)
      ? raw.conditions.filter((c): c is string => typeof c === "string" && c.trim().length > 0)
      : [],
    notes: typeof raw.notes === "string" ? raw.notes : "",
    deathSaves: {
      successes: clamp03(death?.successes),
      failures: clamp03(death?.failures),
    },
    lastRoll: typeof raw.lastRoll === "string" ? raw.lastRoll : undefined,
  };
}

export function clampIndex(index: number, length: number): number {
  if (length <= 0) return 0;
  if (!Number.isFinite(index) || index < 0 || index >= length) return 0;
  return index;
}

export function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function roll2d6(): { a: number; b: number; total: number } {
  const a = 1 + Math.floor(Math.random() * 6);
  const b = 1 + Math.floor(Math.random() * 6);
  return { a, b, total: a + b };
}

export function rollDie(sides: number): number {
  return 1 + Math.floor(Math.random() * sides);
}

export type DiceKind = "2d6" | "d20" | "d20+3" | "d20+5" | "d20+8";

export function formatDice(kind: DiceKind): string {
  if (kind === "2d6") {
    const r = roll2d6();
    return `2d6: ${r.a}+${r.b}=${r.total}`;
  }
  const face = rollDie(20);
  if (kind === "d20") return `d20: ${face}`;
  const bonus = kind === "d20+3" ? 3 : kind === "d20+5" ? 5 : 8;
  return `${kind}: ${face}+${bonus}=${face + bonus}`;
}

/** Drop the current actor one slot. The person behind them becomes current. Last slot wraps to the front. */
export function waitMove(list: Participant[], currentIdx: number): { list: Participant[]; currentIdx: number } {
  if (list.length <= 1) return { list, currentIdx: 0 };
  const idx = clampIndex(currentIdx, list.length);
  const updated = [...list];
  const [person] = updated.splice(idx, 1);
  if (!person) return { list, currentIdx: idx };
  if (idx >= updated.length) {
    updated.unshift(person);
    return { list: updated, currentIdx: updated.length > 1 ? 1 : 0 };
  }
  updated.splice(idx + 1, 0, person);
  return { list: updated, currentIdx: idx };
}

export function removeAt(list: Participant[], currentIdx: number, id: string): { list: Participant[]; currentIdx: number } {
  const idx = list.findIndex((p) => p.id === id);
  if (idx < 0) return { list, currentIdx: clampIndex(currentIdx, list.length) };
  const next = list.filter((p) => p.id !== id);
  let ci = currentIdx;
  if (idx < ci) ci -= 1;
  if (next.length === 0) ci = 0;
  else if (ci >= next.length) ci = next.length - 1;
  else if (ci < 0) ci = 0;
  return { list: next, currentIdx: ci };
}

export function advance(index: number, length: number): number {
  if (length <= 0) return 0;
  const next = index + 1;
  return next >= length ? 0 : next;
}

function clearSavesIfUp(p: Participant): Participant {
  if (p.hp !== null && p.hp > 0) {
    return { ...p, deathSaves: { successes: 0, failures: 0 } };
  }
  return p;
}

/** +/- buttons work even when HP was never set. Healing cannot pass max HP once max is known. */
export function adjustHp(p: Participant, amount: number): Participant {
  const base = p.hp ?? 0;
  let next = Math.max(0, base + amount);
  let maxHp = p.maxHp;
  if (maxHp === null) {
    if (next > 0) maxHp = next;
  } else if (next > maxHp) {
    next = maxHp;
  }
  return clearSavesIfUp({ ...p, hp: next, maxHp });
}

export function setHpField(p: Participant, field: "hp" | "maxHp", value: number | null): Participant {
  if (field === "hp") {
    if (value === null) return { ...p, hp: null };
    let hp = Math.max(0, Math.trunc(value));
    let maxHp = p.maxHp;
    if (maxHp === null && hp > 0) maxHp = hp;
    else if (maxHp !== null && hp > maxHp) maxHp = hp;
    return clearSavesIfUp({ ...p, hp, maxHp });
  }
  if (value === null) return { ...p, maxHp: null };
  const maxHp = Math.max(0, Math.trunc(value));
  let hp = p.hp;
  if (hp === null) hp = maxHp;
  else if (hp > maxHp) hp = maxHp;
  return clearSavesIfUp({ ...p, hp, maxHp });
}

export function freshParticipant(partial: {
  id: string;
  name: string;
  type: "player" | "enemy";
  roll: number | null;
  hp?: number | null;
}): Participant {
  const hp = partial.hp ?? null;
  return {
    id: partial.id,
    name: partial.name,
    type: partial.type,
    roll: partial.roll,
    has_acted: false,
    has_assisted: false,
    hp,
    maxHp: hp,
    conditions: [],
    notes: "",
    deathSaves: { successes: 0, failures: 0 },
  };
}

export function findByName(list: Participant[], name: string): Participant | undefined {
  return list.find((p) => sameName(p.name, name));
}

export function copyForGrok(s: Snapshot): string {
  let text = `Round ${s.roundNumber}\n\nInitiative:\n`;
  if (s.initiative.length === 0) text += "(nobody yet)\n";
  s.initiative.forEach((p, i) => {
    const flags: string[] = [];
    if (i === s.currentIndex) flags.push("CURRENT");
    if (p.has_acted) flags.push("ACTED");
    if (p.has_assisted) flags.push("ASSISTED");
    const hp =
      p.hp === null && p.maxHp === null ? "HP —" : `HP ${p.hp ?? "?"}/${p.maxHp ?? "?"}`;
    const cond = p.conditions.length ? p.conditions.join(", ") : "no conditions";
    const dying =
      p.hp !== null && p.hp <= 0
        ? ` | Death saves ${p.deathSaves.successes} success / ${p.deathSaves.failures} fail`
        : "";
    const flagText = flags.length ? ` — ${flags.join(", ")}` : "";
    text += `${i + 1}. ${p.name} (${p.type}) — Init ${p.roll ?? "—"} — ${hp} — ${cond}${dying}${flagText}\n`;
  });
  text += "\nActions:\n";
  if (s.actions.length === 0) text += "(none yet)\n";
  s.actions.forEach((a, i) => {
    text += `${i + 1}. ${a.player_name}: ${a.action_text}\n`;
    s.assists
      .filter((as) => as.action_id === a.id)
      .forEach((as) => {
        text += `   - Assisted by ${as.helper_name}: ${as.help_description}\n`;
      });
  });
  if (s.gmNotes.trim()) text += `\nGM Notes: ${s.gmNotes.trim()}\n`;
  return text;
}
