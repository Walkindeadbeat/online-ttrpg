import { createServerFn } from "@tanstack/react-start";
import type { DiceKind } from "@/lib/game-rules";

export const unlockGm = createServerFn({ method: "POST" })
  .validator((data: { password: string }) => data)
  .handler(async ({ data }) => {
    const { checkGm } = await import("./game.server");
    return { ok: checkGm(data.password) };
  });

export const getGame = createServerFn({ method: "GET" }).handler(async () => {
  const { loadSnapshot } = await import("./game.server");
  return loadSnapshot();
});

export const rollInitiative = createServerFn({ method: "POST" })
  .validator((data: { name: string }) => data)
  .handler(async ({ data }) => {
    const { playerRoll } = await import("./game.server");
    return playerRoll(data.name);
  });

export const submitAction = createServerFn({ method: "POST" })
  .validator((data: { name: string; text: string }) => data)
  .handler(async ({ data }) => {
    const { playerAct } = await import("./game.server");
    return playerAct(data.name, data.text);
  });

export const waitTurn = createServerFn({ method: "POST" })
  .validator((data: { name: string }) => data)
  .handler(async ({ data }) => {
    const { playerWait } = await import("./game.server");
    return playerWait(data.name);
  });

export const passTurn = createServerFn({ method: "POST" })
  .validator((data: { name: string }) => data)
  .handler(async ({ data }) => {
    const { playerPass } = await import("./game.server");
    return playerPass(data.name);
  });

export const assistTurn = createServerFn({ method: "POST" })
  .validator((data: { name: string; text: string }) => data)
  .handler(async ({ data }) => {
    const { playerAssist } = await import("./game.server");
    return playerAssist(data.name, data.text);
  });

export const addEnemy = createServerFn({ method: "POST" })
  .validator((data: { password: string; name: string; hp: string }) => data)
  .handler(async ({ data }) => {
    const { gmAddEnemy } = await import("./game.server");
    return gmAddEnemy(data.password, data.name, data.hp);
  });

export const setHp = createServerFn({ method: "POST" })
  .validator((data: { password: string; id: string; field: "hp" | "maxHp"; value: number | null }) => data)
  .handler(async ({ data }) => {
    const { gmSetHp } = await import("./game.server");
    return gmSetHp(data.password, data.id, data.field, data.value);
  });

export const bumpHp = createServerFn({ method: "POST" })
  .validator((data: { password: string; id: string; amount: number }) => data)
  .handler(async ({ data }) => {
    const { gmAdjustHp } = await import("./game.server");
    return gmAdjustHp(data.password, data.id, data.amount);
  });

export const toggleCondition = createServerFn({ method: "POST" })
  .validator((data: { password: string; id: string; condition: string }) => data)
  .handler(async ({ data }) => {
    const { gmToggleCondition } = await import("./game.server");
    return gmToggleCondition(data.password, data.id, data.condition);
  });

export const saveCombatantNotes = createServerFn({ method: "POST" })
  .validator((data: { password: string; id: string; notes: string }) => data)
  .handler(async ({ data }) => {
    const { gmSetNotes } = await import("./game.server");
    return gmSetNotes(data.password, data.id, data.notes);
  });

export const markDeathSave = createServerFn({ method: "POST" })
  .validator((data: { password: string; id: string; type: "success" | "failure"; delta: number }) => data)
  .handler(async ({ data }) => {
    const { gmDeathSave } = await import("./game.server");
    return gmDeathSave(data.password, data.id, data.type, data.delta);
  });

export const rollEnemy = createServerFn({ method: "POST" })
  .validator((data: { password: string; id: string; kind: DiceKind }) => data)
  .handler(async ({ data }) => {
    const { gmRollEnemy } = await import("./game.server");
    return gmRollEnemy(data.password, data.id, data.kind);
  });

export const sortRolls = createServerFn({ method: "POST" })
  .validator((data: { password: string }) => data)
  .handler(async ({ data }) => {
    const { gmSort } = await import("./game.server");
    return gmSort(data.password);
  });

export const nextTurn = createServerFn({ method: "POST" })
  .validator((data: { password: string }) => data)
  .handler(async ({ data }) => {
    const { gmNext } = await import("./game.server");
    return gmNext(data.password);
  });

export const waitCurrent = createServerFn({ method: "POST" })
  .validator((data: { password: string }) => data)
  .handler(async ({ data }) => {
    const { gmWaitCurrent } = await import("./game.server");
    return gmWaitCurrent(data.password);
  });

export const newRound = createServerFn({ method: "POST" })
  .validator((data: { password: string }) => data)
  .handler(async ({ data }) => {
    const { gmNewRound } = await import("./game.server");
    return gmNewRound(data.password);
  });

export const saveGmNotes = createServerFn({ method: "POST" })
  .validator((data: { password: string; notes: string }) => data)
  .handler(async ({ data }) => {
    const { gmSaveNotes } = await import("./game.server");
    return gmSaveNotes(data.password, data.notes);
  });

export const removeEnemy = createServerFn({ method: "POST" })
  .validator((data: { password: string; id: string }) => data)
  .handler(async ({ data }) => {
    const { gmRemove } = await import("./game.server");
    return gmRemove(data.password, data.id);
  });

export const rerollInit = createServerFn({ method: "POST" })
  .validator((data: { password: string; id: string }) => data)
  .handler(async ({ data }) => {
    const { gmReroll } = await import("./game.server");
    return gmReroll(data.password, data.id);
  });

export const resetTable = createServerFn({ method: "POST" })
  .validator((data: { password: string }) => data)
  .handler(async ({ data }) => {
    const { gmReset } = await import("./game.server");
    return gmReset(data.password);
  });
