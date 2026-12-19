import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyUsage, addTime, addPlay, monthSummary, monthKey, prevMonthKey, pruneUsage, fmtHours } from "../src/lib/usage.js";

test("monthKey e prevMonthKey", () => {
  assert.equal(monthKey(new Date(2026, 11, 19)), "2026-12");
  assert.equal(prevMonthKey("2026-01"), "2025-12");
  assert.equal(prevMonthKey("2026-12"), "2026-11");
});

test("soma tempo por dia e semana, conta tocadas e ranking", () => {
  let u = emptyUsage();
  u = addTime(u, 600, new Date(2026, 11, 1));
  u = addTime(u, 300, new Date(2026, 11, 1));
  u = addTime(u, 1200, new Date(2026, 11, 20));
  u = addPlay(u, "a", new Date(2026, 11, 2));
  u = addPlay(u, "b", new Date(2026, 11, 3));
  u = addPlay(u, "b", new Date(2026, 11, 4));
  u = addTime(u, 999, new Date(2026, 10, 5)); // mês anterior não mistura
  const s = monthSummary(u, "2026-12");
  assert.equal(s.secs, 2100);
  assert.equal(s.days, 2);
  assert.equal(s.songs, 2);
  assert.equal(s.plays, 3);
  assert.deepEqual(s.top, [{ id: "b", n: 2 }, { id: "a", n: 1 }]);
  assert.deepEqual(s.weeks, [900, 0, 1200, 0]);
  assert.equal(monthSummary(u, "2026-11").secs, 999);
});

test("dia 29+ cai na 5ª semana; mês vazio não quebra", () => {
  const u = addTime(emptyUsage(), 60, new Date(2026, 11, 30));
  assert.equal(monthSummary(u, "2026-12").weeks.length, 5);
  const z = monthSummary(emptyUsage(), "2026-12");
  assert.equal(z.secs, 0); assert.deepEqual(z.top, []);
});

test("não altera o objeto original e remove músicas apagadas", () => {
  const u0 = emptyUsage();
  const u1 = addPlay(u0, "x", new Date(2026, 11, 1));
  assert.deepEqual(u0.months, {});
  const p = pruneUsage(addPlay(u1, "y", new Date(2026, 11, 1)), new Set(["y"]));
  assert.deepEqual(p.months["2026-12"].plays, { y: 1 });
});

test("fmtHours", () => {
  assert.equal(fmtHours(0), "0 min");
  assert.equal(fmtHours(45 * 60), "45 min");
  assert.equal(fmtHours(6 * 3600 + 40 * 60), "6h40");
});
