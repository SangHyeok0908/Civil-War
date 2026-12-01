import { expect, test } from "vitest";
import { matchMembers } from "./member-search";

const members = ["하여름#TEST", "여울#TEST", "AbC#TEST", "여름#TEST"].map(
  (displayName) => ({ displayName }),
);
const names = (query: string) =>
  matchMembers(members, query).map((m) => m.displayName);

test("prefixMatchesComeFirst", () => {
  expect(names("여")).toEqual(["여울#TEST", "여름#TEST", "하여름#TEST"]);
});
test("ignoresCaseAndSpaces", () => {
  expect(names(" ab c ")).toEqual(["AbC#TEST"]);
});
test("noMatchReturnsEmpty", () => {
  expect(names("없는이름")).toEqual([]);
});
test("emptyQueryReturnsAll", () => {
  expect(names("  ")).toEqual(members.map((m) => m.displayName));
});
