import { getSql } from "@/lib/db";
import {
  adjustHp,
  advance,
  clampIndex,
  copyForGrok,
  findByName,
  formatDice,
  freshParticipant,
  normalizeParticipant,
  removeAt,
  roll2d6,
  setHpField,
  waitMove,
  type ActionRow,
  type AssistRow,
  type DiceKind,
  type GameState,
  type Participant,
  type Snapshot,
} from "@/lib/game-rules";

// The GM password lives in the GM_PASSWORD env var (server-only, never in git).
// Unset or empty => GM is locked for everyone (fail closed).
export function checkGm(password: string): boolean {
  const expected = process.env.GM_PASSWORD?.trim();
  if (!expected || typeof password !== "string") return false;
  return password === expected;
}

type StateRow = {
  round_number: number;
  current_index: number;
  initiative: unknown;
  gm_notes: string;
  version: number;
};

function asInitiative(value: unknown): Participant[] {
  let raw = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = [];
    }
  }
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => normalizeParticipant(item as Partial<Participant>));
}

function stamp(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return typeof value === "string" ? value : "";
}

async function readState(): Promise<GameState> {
  const sql = await getSql();
  const rows = await sql<StateRow>`
    select round_number, current_index, initiative, gm_notes, version
    from game_state where id = 1
  `;
  const row = rows[0];
  if (!row) {
    return { roundNumber: 1, currentIndex: 0, initiative: [], gmNotes: "", version: 1 };
  }
  const initiative = asInitiative(row.initiative);
  return {
    roundNumber: row.round_number,
    currentIndex: clampIndex(row.current_index, initiative.length),
    initiative,
    gmNotes: row.gm_notes ?? "",
    version: row.version,
  };
}

async function readLog(round: number): Promise<{ actions: ActionRow[]; assists: AssistRow[] }> {
  const sql = await getSql();
  const actions = await sql<ActionRow>`
    select id, round_number, player_name, action_text, created_at
    from actions where round_number = ${round} order by created_at, id
  `;
  const assists = await sql<AssistRow>`
    select id, round_number, action_id, helper_name, help_description, created_at
    from assists where round_number = ${round} order by id
  `;
  return {
    actions: actions.map((a) => ({ ...a, created_at: stamp(a.created_at) })),
    assists: assists.map((a) => ({ ...a, created_at: stamp(a.created_at) })),
  };
}

export async function loadSnapshot(): Promise<Snapshot> {
  const state = await readState();
  const log = await readLog(state.roundNumber);
  return { ...state, ...log };
}

async function commit(prev: GameState, next: Omit<GameState, "version">): Promise<boolean> {
  const sql = await getSql();
  const rows = await sql.query<{ version: number }>(
    `update game_state
        set round_number = $1,
            current_index = $2,
            initiative = $3::jsonb,
            gm_notes = $4,
            version = version + 1
      where id = 1 and version = $5
      returning version`,
    [next.roundNumber, next.currentIndex, JSON.stringify(next.initiative), next.gmNotes, prev.version],
  );
  return rows.length > 0;
}

type Side = { action?: { name: string; text: string }; assist?: { actionId: number; name: string; text: string } };

type MutateResult =
  | { ok: true; snapshot: Snapshot; detail?: string }
  | { ok: false; error: string; snapshot: Snapshot };

async function mutate(
  apply: (state: GameState, log: { actions: ActionRow[]; assists: AssistRow[] }) =>
    | { error: string }
    | { state: Omit<GameState, "version">; side?: Side; detail?: string },
): Promise<MutateResult> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const state = await readState();
    const log = await readLog(state.roundNumber);
    const result = apply(state, log);
    if ("error" in result) {
      return { ok: false, error: result.error, snapshot: { ...state, ...log } };
    }
    const wrote = await commit(state, result.state);
    if (!wrote) continue;
    const sql = await getSql();
    if (result.side?.action) {
      await sql`
        insert into actions (round_number, player_name, action_text)
        values (${result.state.roundNumber}, ${result.side.action.name}, ${result.side.action.text})
      `;
    }
    if (result.side?.assist) {
      await sql`
        insert into assists (round_number, action_id, helper_name, help_description)
        values (
          ${result.state.roundNumber},
          ${result.side.assist.actionId},
          ${result.side.assist.name},
          ${result.side.assist.text}
        )
      `;
    }
    return { ok: true, snapshot: await loadSnapshot(), detail: result.detail };
  }
  return { ok: false, error: "The table was busy. Try that again.", snapshot: await loadSnapshot() };
}

function requireGm(password: string): string | null {
  if (!checkGm(password)) return "Wrong password";
  return null;
}

export async function playerRoll(name: string): Promise<MutateResult> {
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "Type a name first.", snapshot: await loadSnapshot() };
  return mutate((state) => {
    const existing = findByName(state.initiative, trimmed);
    if (existing?.roll != null) return { error: "Initiative is locked for this fight." };
    const roll = roll2d6().total;
    const initiative = existing
      ? state.initiative.map((p) => (p.id === existing.id ? { ...p, roll } : p))
      : [...state.initiative, freshParticipant({ id: crypto.randomUUID(), name: trimmed, type: "player", roll })];
    return { state: { ...state, initiative } };
  });
}

export async function playerAct(name: string, text: string): Promise<MutateResult> {
  const trimmed = name.trim();
  const action = text.trim();
  if (!trimmed || !action) return { ok: false, error: "Write an action first.", snapshot: await loadSnapshot() };
  return mutate((state) => {
    const current = state.initiative[state.currentIndex];
    if (!current || current.type !== "player" || !findByName([current], trimmed)) {
      return { error: "It is not your turn." };
    }
    const me = findByName(state.initiative, trimmed);
    if (!me) return { error: "Roll initiative before you act." };
    if (me.has_acted || me.has_assisted) return { error: "You already used your turn this round." };
    const initiative = state.initiative.map((p) => (p.id === me.id ? { ...p, has_acted: true } : p));
    return {
      state: { ...state, initiative },
      side: { action: { name: me.name, text: action } },
    };
  });
}

export async function playerWait(name: string): Promise<MutateResult> {
  const trimmed = name.trim();
  return mutate((state) => {
    const current = state.initiative[state.currentIndex];
    if (!current || !findByName([current], trimmed)) return { error: "It is not your turn." };
    const me = findByName(state.initiative, trimmed);
    if (me?.has_acted || me?.has_assisted) return { error: "You already used your turn this round." };
    const moved = waitMove(state.initiative, state.currentIndex);
    return { state: { ...state, initiative: moved.list, currentIndex: moved.currentIdx } };
  });
}

export async function playerPass(name: string): Promise<MutateResult> {
  const trimmed = name.trim();
  return mutate((state) => {
    const current = state.initiative[state.currentIndex];
    if (!current || !findByName([current], trimmed)) return { error: "It is not your turn." };
    if (!current.has_acted) return { error: "Submit an action before you pass the turn." };
    return { state: { ...state, currentIndex: advance(state.currentIndex, state.initiative.length) } };
  });
}

export async function playerAssist(name: string, text: string): Promise<MutateResult> {
  const trimmed = name.trim();
  const help = text.trim();
  if (!help) return { ok: false, error: "Say how you are helping.", snapshot: await loadSnapshot() };
  return mutate((state, log) => {
    const current = state.initiative[state.currentIndex];
    if (!current || current.type !== "player") return { error: "You can only assist a player's action." };
    if (findByName([current], trimmed)) return { error: "You can't assist your own turn." };
    const me = findByName(state.initiative, trimmed);
    if (!me || me.type !== "player") return { error: "Roll initiative before you assist." };
    if (me.has_acted || me.has_assisted) return { error: "You already used your turn this round." };
    const latest = [...log.actions].reverse().find((a) => a.player_name === current.name);
    if (!latest) return { error: "Wait until they submit an action, then you can assist." };
    const initiative = state.initiative.map((p) =>
      p.id === me.id ? { ...p, has_assisted: true, has_acted: true } : p,
    );
    return {
      state: { ...state, initiative },
      side: { assist: { actionId: latest.id, name: me.name, text: help } },
    };
  });
}

function gate(password: string, snapshotPromise?: Promise<Snapshot>): Promise<MutateResult> | null {
  const error = requireGm(password);
  if (!error) return null;
  return (snapshotPromise ?? loadSnapshot()).then((snapshot) => ({ ok: false as const, error, snapshot }));
}

export async function gmAddEnemy(password: string, name: string, hpText: string): Promise<MutateResult> {
  const denied = gate(password);
  if (denied) return denied;
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: "Enemy needs a name.", snapshot: await loadSnapshot() };
  let hp: number | null = null;
  if (hpText.trim()) {
    const n = Number(hpText);
    if (!Number.isFinite(n)) return { ok: false, error: "HP has to be a number.", snapshot: await loadSnapshot() };
    hp = Math.max(0, Math.trunc(n));
  }
  return mutate((state) => {
    const roll = roll2d6().total;
    const enemy = freshParticipant({
      id: crypto.randomUUID(),
      name: trimmed,
      type: "enemy",
      roll,
      hp,
    });
    return { state: { ...state, initiative: [...state.initiative, enemy] }, detail: `${trimmed} rolled ${roll}.` };
  });
}

export async function gmSetHp(
  password: string,
  id: string,
  field: "hp" | "maxHp",
  value: number | null,
): Promise<MutateResult> {
  const denied = gate(password);
  if (denied) return denied;
  if (value !== null && !Number.isFinite(value)) {
    return { ok: false, error: "HP has to be a number.", snapshot: await loadSnapshot() };
  }
  return mutate((state) => {
    if (!state.initiative.some((p) => p.id === id)) return { error: "That combatant is gone." };
    return {
      state: {
        ...state,
        initiative: state.initiative.map((p) => (p.id === id ? setHpField(p, field, value) : p)),
      },
    };
  });
}

export async function gmAdjustHp(password: string, id: string, amount: number): Promise<MutateResult> {
  const denied = gate(password);
  if (denied) return denied;
  return mutate((state) => {
    if (!state.initiative.some((p) => p.id === id)) return { error: "That combatant is gone." };
    return {
      state: {
        ...state,
        initiative: state.initiative.map((p) => (p.id === id ? adjustHp(p, amount) : p)),
      },
    };
  });
}

export async function gmToggleCondition(password: string, id: string, condition: string): Promise<MutateResult> {
  const denied = gate(password);
  if (denied) return denied;
  const label = condition.trim().slice(0, 40);
  if (!label) return { ok: false, error: "Condition needs a name.", snapshot: await loadSnapshot() };
  return mutate((state) => {
    const target = state.initiative.find((p) => p.id === id);
    if (!target) return { error: "That combatant is gone." };
    const has = target.conditions.some((c) => c.toLowerCase() === label.toLowerCase());
    const conditions = has
      ? target.conditions.filter((c) => c.toLowerCase() !== label.toLowerCase())
      : [...target.conditions, label];
    return {
      state: {
        ...state,
        initiative: state.initiative.map((p) => (p.id === id ? { ...p, conditions } : p)),
      },
    };
  });
}

export async function gmSetNotes(password: string, id: string, notes: string): Promise<MutateResult> {
  const denied = gate(password);
  if (denied) return denied;
  return mutate((state) => ({
    state: {
      ...state,
      initiative: state.initiative.map((p) => (p.id === id ? { ...p, notes } : p)),
    },
  }));
}

export async function gmDeathSave(
  password: string,
  id: string,
  type: "success" | "failure",
  delta: number,
): Promise<MutateResult> {
  const denied = gate(password);
  if (denied) return denied;
  return mutate((state) => {
    const target = state.initiative.find((p) => p.id === id);
    if (!target) return { error: "That combatant is gone." };
    const current = target.deathSaves;
    const next = {
      successes: type === "success" ? Math.max(0, Math.min(3, current.successes + delta)) : current.successes,
      failures: type === "failure" ? Math.max(0, Math.min(3, current.failures + delta)) : current.failures,
    };
    const initiative = state.initiative.map((p) => {
      if (p.id !== id) return p;
      if (next.successes >= 3) {
        const hp = 1;
        const maxHp = p.maxHp === null || p.maxHp < hp ? hp : p.maxHp;
        return { ...p, hp, maxHp, deathSaves: { successes: 0, failures: 0 } };
      }
      return { ...p, deathSaves: next };
    });
    return { state: { ...state, initiative } };
  });
}

export async function gmRollEnemy(password: string, id: string, kind: DiceKind): Promise<MutateResult> {
  const denied = gate(password);
  if (denied) return denied;
  const result = formatDice(kind);
  return mutate((state) => {
    const target = state.initiative.find((p) => p.id === id);
    if (!target) return { error: "That combatant is gone." };
    const notes = target.notes ? `${target.notes} | ${result}` : result;
    return {
      state: {
        ...state,
        initiative: state.initiative.map((p) => (p.id === id ? { ...p, notes, lastRoll: result } : p)),
      },
      detail: result,
    };
  });
}

export async function gmSort(password: string): Promise<MutateResult> {
  const denied = gate(password);
  if (denied) return denied;
  return mutate((state) => ({
    state: {
      ...state,
      currentIndex: 0,
      initiative: [...state.initiative].sort((a, b) => (b.roll ?? -1) - (a.roll ?? -1)),
    },
  }));
}

export async function gmNext(password: string): Promise<MutateResult> {
  const denied = gate(password);
  if (denied) return denied;
  return mutate((state) => ({
    state: { ...state, currentIndex: advance(state.currentIndex, state.initiative.length) },
  }));
}

export async function gmWaitCurrent(password: string): Promise<MutateResult> {
  const denied = gate(password);
  if (denied) return denied;
  return mutate((state) => {
    const moved = waitMove(state.initiative, state.currentIndex);
    return { state: { ...state, initiative: moved.list, currentIndex: moved.currentIdx } };
  });
}

export async function gmNewRound(password: string): Promise<MutateResult> {
  const denied = gate(password);
  if (denied) return denied;
  return mutate((state) => ({
    state: {
      ...state,
      currentIndex: 0,
      roundNumber: state.roundNumber + 1,
      initiative: state.initiative.map((p) => ({ ...p, has_acted: false, has_assisted: false })),
    },
  }));
}

export async function gmSaveNotes(password: string, notes: string): Promise<MutateResult> {
  const denied = gate(password);
  if (denied) return denied;
  return mutate((state) => ({ state: { ...state, gmNotes: notes } }));
}

export async function gmRemove(password: string, id: string): Promise<MutateResult> {
  const denied = gate(password);
  if (denied) return denied;
  return mutate((state) => {
    const target = state.initiative.find((p) => p.id === id);
    if (!target) return { error: "That combatant is gone." };
    if (target.type !== "enemy") return { error: "Players leave on their own phone. Only enemies can be removed." };
    const removed = removeAt(state.initiative, state.currentIndex, id);
    return { state: { ...state, initiative: removed.list, currentIndex: removed.currentIdx } };
  });
}

export async function gmReroll(password: string, id: string): Promise<MutateResult> {
  const denied = gate(password);
  if (denied) return denied;
  const roll = roll2d6().total;
  return mutate((state) => {
    if (!state.initiative.some((p) => p.id === id)) return { error: "That combatant is gone." };
    return {
      state: {
        ...state,
        initiative: state.initiative.map((p) => (p.id === id ? { ...p, roll } : p)),
      },
      detail: `Re-roll: ${roll}`,
    };
  });
}

export async function gmReset(password: string): Promise<MutateResult> {
  const denied = gate(password);
  if (denied) return denied;
  const sql = await getSql();
  await sql.query(`delete from assists`);
  await sql.query(`delete from actions`);
  await sql.query(
    `update game_state
        set round_number = 1,
            current_index = 0,
            initiative = '[]'::jsonb,
            gm_notes = '',
            version = version + 1
      where id = 1`,
  );
  return { ok: true, snapshot: await loadSnapshot() };
}

export function renderCopy(snapshot: Snapshot): string {
  return copyForGrok(snapshot);
}
