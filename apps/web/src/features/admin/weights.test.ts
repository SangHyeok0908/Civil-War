import { expect, test } from "vitest";
import {
  fillRemainder,
  isHundred,
  maxWeight,
  stepWeight,
  total,
  weightChanges,
} from "./weights";

const base = {
  damage: 30,
  growth: 20,
  combat: 20,
  vision: 10,
  objective: 10,
  deaths: 7,
  win: 3,
};
const rules = (top = base) => ({
  TOP: top,
  JUNGLE: base,
  MIDDLE: base,
  BOTTOM: base,
  UTILITY: base,
});

test("repeatedStepsStayOnOneDecimal", () => {
  let value = 0;
  for (let n = 0; n < 30; n++) value = stepWeight(value, 0.1, "damage");
  expect(value).toBe(3);
});
test("stepClampsToRange", () => {
  expect(maxWeight("win")).toBe(5);
  expect(maxWeight("damage")).toBe(100);
  expect(stepWeight(4.9, 0.5, "win")).toBe(5);
  expect(stepWeight(0, -0.1, "damage")).toBe(0);
});
test("fillRemainderAddsShortage", () => {
  const short = { ...base, damage: 27 };
  expect(total(short)).toBe(97);
  const filled = fillRemainder(short, "damage");
  expect(filled.damage).toBe(30);
  expect(isHundred(total(filled))).toBe(true);
  expect(short.damage).toBe(27);
});
test("fillRemainderClampsToRange", () => {
  expect(fillRemainder({ ...base, damage: 20 }, "win").win).toBe(5);
  expect(
    fillRemainder({ ...base, damage: 43, deaths: 4 }, "deaths").deaths,
  ).toBe(0);
});
test("weightChangesListsOnlyDifferences", () => {
  expect(
    weightChanges(rules(), rules({ ...base, damage: 35, growth: 15 })),
  ).toEqual([
    { role: "TOP", metric: "damage", from: 30, to: 35 },
    { role: "TOP", metric: "growth", from: 20, to: 15 },
  ]);
});
test("identicalRulesHaveNoChanges", () => {
  expect(
    weightChanges(rules(), rules({ ...base, damage: 30.0000001 })),
  ).toEqual([]);
});
