import { metricName, roles } from "../../components/Common";

export type Weights = Record<string, number>;

export const maxWeight = (metric: string) => (metric === "win" ? 5 : 100);
export const total = (weights: Weights) =>
  Object.values(weights).reduce((a, b) => a + b, 0);
// Weights move by 0.1, so anything closer than that to 100 is a rounding artefact.
export const isHundred = (sum: number) => Math.abs(sum - 100) < 0.05;

/** Adds delta, keeps one decimal and stays inside the metric's allowed range. */
export function stepWeight(value: number, delta: number, metric: string) {
  const next = Math.round((value + delta) * 10) / 10;
  return Math.min(maxWeight(metric), Math.max(0, next));
}

/** Puts what is missing from (or over) 100 into one metric, as far as its range allows. */
export function fillRemainder(weights: Weights, metric: string): Weights {
  return {
    ...weights,
    [metric]: stepWeight(weights[metric], 100 - total(weights), metric),
  };
}

export function weightChanges(
  previous: Record<string, Weights>,
  draft: Record<string, Weights>,
) {
  return roles.flatMap((role) =>
    Object.keys(metricName)
      .filter(
        (metric) =>
          Math.abs(previous[role][metric] - draft[role][metric]) >= 0.05,
      )
      .map((metric) => ({
        role: role as string,
        metric,
        from: previous[role][metric],
        to: draft[role][metric],
      })),
  );
}
