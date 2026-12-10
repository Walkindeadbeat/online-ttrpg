import assert from "node:assert/strict";
import test from "node:test";
import {
  adjustHp,
  freshParticipant,
  removeAt,
  setHpField,
  waitMove,
} from "./game-rules.ts";

function p(name: string): ReturnType<typeof freshParticipant> {
  return freshParticipant({ id: name, name, type: "player", roll: 1 });
}

test("wait from the middle drops one spot and passes the turn", () => {
  const moved = waitMove([p("A"), p("B"), p("C")], 1);
  assert.deepEqual(
    moved.list.map((x) => x.name),
    ["A", "C", "B"],
  );
  assert.equal(moved.list[moved.currentIdx]?.name, "C");
});

test("wait from the last slot wraps to the front and the old first person acts", () => {
  const moved = waitMove([p("A"), p("B"), p("C")], 2);
  assert.deepEqual(
    moved.list.map((x) => x.name),
    ["C", "A", "B"],
  );
  assert.equal(moved.list[moved.currentIdx]?.name, "A");
});

test("removing the current person does not skip the next one", () => {
  const next = removeAt([p("A"), p("B"), p("C")], 1, "B");
  assert.deepEqual(
    next.list.map((x) => x.name),
    ["A", "C"],
  );
  assert.equal(next.list[next.currentIdx]?.name, "C");
});

test("removing someone above the current turn shifts the pointer back", () => {
  const next = removeAt([p("A"), p("B"), p("C")], 2, "A");
  assert.equal(next.list[next.currentIdx]?.name, "C");
});

test("HP buttons work from a blank and healing stops at max", () => {
  const blank = freshParticipant({ id: "e", name: "Thug", type: "enemy", roll: 4, hp: null });
  const opened = adjustHp({ ...blank, hp: null, maxHp: null }, 10);
  assert.equal(opened.hp, 10);
  assert.equal(opened.maxHp, 10);
  const capped = adjustHp(opened, 10);
  assert.equal(capped.hp, 10);
  const hurt = adjustHp(opened, -3);
  assert.equal(hurt.hp, 7);
  assert.equal(hurt.maxHp, 10);
});

test("typing a Grok HP into a blank sets both current and max", () => {
  const blank = freshParticipant({ id: "e", name: "Thug", type: "enemy", roll: 4, hp: null });
  const set = setHpField({ ...blank, hp: null, maxHp: null }, "hp", 14);
  assert.equal(set.hp, 14);
  assert.equal(set.maxHp, 14);
});
