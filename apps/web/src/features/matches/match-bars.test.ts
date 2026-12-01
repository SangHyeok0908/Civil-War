import { expect, test } from "vitest";
import { barColumns, columnMax, share } from "./match-bars";

const player = (over: object) => ({
  championDamage: 0,
  damageTaken: 0,
  laneCs: 0,
  neutralCs: 0,
  goldEarned: 0,
  visionScore: 0,
  objectiveDamage: 0,
  ...over,
});

test("columnMaxUsesAllPlayersAndAddsBothCsKinds", () => {
  const max = columnMax([
    player({ championDamage: 100, laneCs: 200, neutralCs: 10 }),
    player({ championDamage: 400, laneCs: 20, neutralCs: 150 }),
  ]);
  expect(max.championDamage).toBe(400);
  expect(max.cs).toBe(210);
  expect(Object.keys(max)).toEqual(barColumns.map((c) => c.key));
});
test("shareIsAPercentOfTheLargestValue", () => {
  expect(share(50, 200)).toBe(25);
  expect(share(200, 200)).toBe(100);
});
test("shareStaysInRangeForEmptyOrOddValues", () => {
  expect(share(0, 0)).toBe(0);
  expect(share(10, 0)).toBe(0);
  expect(share(-5, 100)).toBe(0);
  expect(share(300, 200)).toBe(100);
});
