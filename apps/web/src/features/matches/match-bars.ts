import type { PublicParticipant } from "../../types";

type Numbers = Pick<
  PublicParticipant,
  | "championDamage"
  | "damageTaken"
  | "laneCs"
  | "neutralCs"
  | "goldEarned"
  | "visionScore"
  | "objectiveDamage"
>;

/** Record columns drawn as a bar, in table order. */
export const barColumns = [
  {
    key: "championDamage",
    label: "가한 피해",
    value: (p: Numbers) => p.championDamage,
  },
  {
    key: "damageTaken",
    label: "받은 피해",
    value: (p: Numbers) => p.damageTaken,
  },
  { key: "cs", label: "CS", value: (p: Numbers) => p.laneCs + p.neutralCs },
  { key: "goldEarned", label: "골드", value: (p: Numbers) => p.goldEarned },
  { key: "visionScore", label: "시야", value: (p: Numbers) => p.visionScore },
  {
    key: "objectiveDamage",
    label: "목표물",
    value: (p: Numbers) => p.objectiveDamage,
  },
] as const;

export type BarKey = (typeof barColumns)[number]["key"];

/** The largest value of each column among every player of the match. */
export function columnMax(players: Numbers[]) {
  return Object.fromEntries(
    barColumns.map((column) => [
      column.key,
      Math.max(0, ...players.map(column.value)),
    ]),
  ) as Record<BarKey, number>;
}

/** Bar length in percent of the largest value, kept between 0 and 100. */
export const share = (value: number, max: number) =>
  max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
