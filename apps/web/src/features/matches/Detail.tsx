import { Fragment, useId, useState } from "react";
import { useRemote } from "../../api";
import type { Match, PublicParticipant, Rules, Score } from "../../types";
import {
  Heading,
  Loading,
  ErrorBox,
  RuleNote,
  kst,
  number,
  roleName,
  score,
  metricName,
  shortPatch,
} from "../../components/Common";
import { ChampionItemIcon } from "../../components/ChampionItemIcon";
import { type BarKey, barColumns, columnMax, share } from "./match-bars";

type Weights = Rules["weightsByRole"];

const isPending = (match: Match) => match.evaluationStatus !== "ready";
export function MatchDetail({ matchKey }: { matchKey: string }) {
  const result = useRemote<Match>(
    "/api/matches/" + encodeURIComponent(matchKey),
    isPending,
  );
  if (result.loading) {
    return <Loading />;
  }
  if (result.error) {
    return <ErrorBox error={result.error} retry={result.reload} />;
  }
  const match = result.data!;
  return (
    <>
      <Heading eyebrow="MATCH REPORT" title="경기 상세">
        <a href="/matches" className="secondary link-button">
          경기 목록
        </a>
      </Heading>
      <div className="meta-bar">
        <span>{kst(match.startedAtUtc)}</span>
        <span>
          {Math.floor(match.durationSeconds / 60)}분{" "}
          {match.durationSeconds % 60}초
        </span>
        <span>패치 {shortPatch(match.patch)}</span>
      </div>
      {match.evaluationStatus !== "ready" && (
        <div role="status" className="notice amber">
          계산 중 · 전적 수치는 확인할 수 있습니다.{" "}
          <button className="secondary" onClick={result.reload}>
            점수 새로고침
          </button>
        </div>
      )}
      {match.scoringVersion ? (
        <WeightedTeams match={match} version={match.scoringVersion} />
      ) : (
        <Teams match={match} />
      )}
      <RuleNote version={match.scoringVersion} />
      <p className="caption">
        점수·순위·누적 통계는 같은 평가 세대를 사용합니다. 원본 수치는 운영자도
        편집할 수 없습니다.
      </p>
    </>
  );
}

function Teams({ match, weights }: { match: Match; weights?: Weights }) {
  return ([100, 200] as const).map((teamId) => (
    <TeamReport key={teamId} teamId={teamId} match={match} weights={weights} />
  ));
}

/** The weights only label the score bars, so the records do not wait or fail for them. */
function WeightedTeams({ match, version }: { match: Match; version: string }) {
  const rules = useRemote<Rules>(
    "/api/scoring-versions/" + encodeURIComponent(version),
  );
  return <Teams match={match} weights={rules.data?.weightsByRole} />;
}

function TeamReport({
  teamId,
  match,
  weights,
}: {
  teamId: 100 | 200;
  match: Match;
  weights?: Weights;
}) {
  const max = columnMax(match.participants);
  const participants = match.participants.filter(
    (participant) => participant.teamId === teamId,
  );
  const isWinner = participants[0]?.win;

  return (
    <section className="panel team-panel">
      <div className="panel-heading">
        <h2>
          <span className={isWinner ? "victory" : "defeat"}>
            {isWinner ? "승리" : "패배"}
          </span>
          <span className="subtle">
            {" "}
            {teamId === 100 ? "블루팀" : "레드팀"}
          </span>
        </h2>
        <span>
          {participants.reduce(
            (total, participant) => total + participant.kills,
            0,
          )}{" "}
          킬 ·{" "}
          {number(
            participants.reduce(
              (total, participant) => total + participant.goldEarned,
              0,
            ),
          )}{" "}
          골드
        </span>
      </div>
      <div
        className="table-scroll"
        tabIndex={0}
        aria-label={`${teamId === 100 ? "블루" : "레드"}팀 전적 표 가로 스크롤`}
      >
        <table className="records">
          <thead>
            <tr>
              {[
                "참가자 / 챔피언",
                "활약",
                "포지션",
                "K / D / A",
                "가한 피해",
                "받은 피해",
                "CS",
                "골드",
                "시야",
                "목표물 / 포탑",
                "최종 아이템",
              ].map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {participants.map((participant) => (
              <PlayerRow
                key={participant.playerId}
                participant={participant}
                match={match}
                max={max}
                weights={weights}
              />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function PlayerRow({
  participant,
  match,
  max,
  weights,
}: {
  participant: PublicParticipant;
  match: Match;
  max: Record<BarKey, number>;
  weights?: Weights;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const playerScore = match.scores.find(
    (gameScore) => gameScore.playerId === participant.playerId,
  );
  const tied =
    !!playerScore &&
    match.scores.filter((gameScore) => gameScore.rank === playerScore.rank)
      .length > 1;
  return (
    <Fragment>
      <tr data-testid="player-row" className={open ? "expanded" : undefined}>
        <td>
          {participant.memberId ? (
            <a
              className="player-name"
              href={"/members/" + participant.memberId}
            >
              {participant.displayName}
            </a>
          ) : (
            <span className="player-name">{participant.displayName}</span>
          )}
          <ChampionItemIcon id={participant.championId} />
        </td>
        <td>
          {playerScore ? (
            <button
              type="button"
              className="score-toggle"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => setOpen(!open)}
            >
              <strong className="score">{score(playerScore.score)}</strong>
              <small>
                {tied ? "공동 " : ""}
                {playerScore.rank}위 · 항목 {open ? "접기" : "보기"}
              </small>
            </button>
          ) : (
            <span className="subtle">계산 중</span>
          )}
        </td>
        <td>
          <span className="role">{roleName[participant.role]}</span>
        </td>
        <td className="nowrap kda">
          <span>
            <b>{participant.kills}</b> /{" "}
            <b className="deaths">{participant.deaths}</b> /{" "}
            <b>{participant.assists}</b>
          </span>
          <small>
            {participant.deaths === 0
              ? "Perfect"
              : (
                  (participant.kills + participant.assists) /
                  participant.deaths
                ).toFixed(2) + " KDA"}
          </small>
        </td>
        {barColumns.map((column) => {
          const value = column.value(participant);
          const top = value > 0 && value === max[column.key];
          return (
            <td key={column.key} className={"stat stat-" + column.key}>
              <span className={top ? "top" : undefined}>{number(value)}</span>
              <span className="stat-bar" aria-hidden="true">
                <i style={{ width: share(value, max[column.key]) + "%" }} />
                {column.key === "objectiveDamage" && (
                  <i
                    className="turret"
                    style={{
                      width:
                        share(participant.turretDamage, max[column.key]) + "%",
                    }}
                  />
                )}
              </span>
              {column.key === "objectiveDamage" && (
                <small>포탑 {number(participant.turretDamage)}</small>
              )}
              {top && <span className="sr-only">경기 최고</span>}
            </td>
          );
        })}
        <td>
          <div className="items">
            {participant.items.map((itemId, index) => (
              <ChampionItemIcon
                key={index + ":" + itemId}
                id={itemId}
                kind="item"
              />
            ))}
          </div>
        </td>
      </tr>
      {playerScore && open && (
        <tr className="breakdown-row">
          <td colSpan={11}>
            <ScoreBreakdown
              id={panelId}
              name={participant.displayName}
              gameScore={playerScore}
              weights={weights?.[participant.role]}
            />
          </td>
        </tr>
      )}
    </Fragment>
  );
}

/** Each scoring item as a 0–100 bar with the average line and its weight. */
function ScoreBreakdown({
  id,
  name,
  gameScore,
  weights,
}: {
  id: string;
  name: string;
  gameScore: Score;
  weights?: Record<string, number>;
}) {
  return (
    <div
      id={id}
      className="breakdown"
      role="group"
      aria-label={name + " 활약 점수 항목"}
    >
      <p className="breakdown-guide">
        <strong>{roleName[gameScore.role]} 기준 항목 점수 (0–100)</strong>
        세로선은 같은 포지션의 평균 수준인 50입니다.
        {weights &&
          " 항목 점수에 가중치를 곱한 값을 모두 더하면 활약 점수가 됩니다."}
      </p>
      <dl>
        {Object.keys(metricName)
          .filter((key) => key in gameScore.breakdown)
          .map((key) => {
            const value = gameScore.breakdown[key];
            const weight = weights?.[key];
            return (
              <div key={key} className={value >= 50 ? "above" : "below"}>
                <dt>
                  {metricName[key]}
                  {weight !== undefined && <small>가중치 {weight}%</small>}
                </dt>
                <dd>
                  <span className="track" aria-hidden="true">
                    <i style={{ width: share(value, 100) + "%" }} />
                  </span>
                  <strong>{score(value)}</strong>
                  {weight !== undefined && (
                    <small>+{score((value * weight) / 100)}점</small>
                  )}
                </dd>
              </div>
            );
          })}
      </dl>
    </div>
  );
}
