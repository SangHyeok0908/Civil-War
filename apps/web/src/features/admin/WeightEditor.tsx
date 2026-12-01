import { metricName, roleName } from "../../components/Common";
import type { Role } from "../../types";
import {
  fillRemainder,
  isHundred,
  maxWeight,
  stepWeight,
  total,
  type Weights,
} from "./weights";

/** One position's weights: a bar of the shares and a slider for each metric. */
export function WeightEditor({
  role,
  weights,
  onChange,
}: {
  role: Role;
  weights: Weights;
  onChange: (next: Weights) => void;
}) {
  const sum = total(weights);
  const balanced = isHundred(sum);
  const metrics = Object.keys(metricName);
  const set = (metric: string, value: number) =>
    onChange({ ...weights, [metric]: value });
  return (
    <section
      className={balanced ? "weight-card" : "weight-card invalid"}
      aria-label={roleName[role] + " 가중치"}
    >
      <header>
        <h3>{roleName[role]}</h3>
        <span className="weight-total" role="status">
          {balanced
            ? "합계 100"
            : `합계 ${sum.toFixed(1)} · ${Math.abs(100 - sum).toFixed(1)} ${sum > 100 ? "초과" : "부족"}`}
        </span>
      </header>
      <div className="weight-bar" aria-hidden="true">
        {metrics.map((metric) => (
          <span
            key={metric}
            className={"metric-" + metric}
            style={{ flexGrow: Math.max(0, weights[metric]) }}
          />
        ))}
        {sum < 100 && !balanced && (
          <span className="rest" style={{ flexGrow: 100 - sum }} />
        )}
      </div>
      <ul className="weight-rows">
        {metrics.map((metric) => {
          const name = roleName[role] + " " + metricName[metric];
          const value = weights[metric];
          return (
            <li key={metric}>
              <span className="weight-name">
                <i className={"metric-" + metric} aria-hidden="true" />
                {metricName[metric]}
                {metric === "win" && <small>최대 5</small>}
              </span>
              <button
                type="button"
                className="secondary step"
                aria-label={name + " 0.1 줄이기"}
                disabled={value <= 0}
                onClick={() => set(metric, stepWeight(value, -0.1, metric))}
              >
                −
              </button>
              <input
                type="range"
                aria-label={name + " 가중치"}
                min="0"
                max={maxWeight(metric)}
                step="0.5"
                value={value}
                onChange={(e) =>
                  set(metric, stepWeight(Number(e.target.value), 0, metric))
                }
              />
              <button
                type="button"
                className="secondary step"
                aria-label={name + " 0.1 늘리기"}
                disabled={value >= maxWeight(metric)}
                onClick={() => set(metric, stepWeight(value, 0.1, metric))}
              >
                +
              </button>
              <output>{value.toFixed(1)}</output>
              {!balanced && (
                <button
                  type="button"
                  className="secondary fill"
                  aria-label={name + "에 남은 값 반영"}
                  title={
                    sum > 100
                      ? "초과한 값을 이 항목에서 뺍니다"
                      : "부족한 값을 이 항목에 더합니다"
                  }
                  onClick={() => onChange(fillRemainder(weights, metric))}
                >
                  {sum > 100 ? "빼기" : "채우기"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
