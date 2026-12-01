import { useState } from "react";
import { api, useRemote } from "../../api";
import { MemberAvatar } from "../../components/MemberAvatar";
import { MemberCard, MemberCardLegend } from "../../components/MemberCard";
import type {
  PublicMember,
  RankLookup,
  Recommendation as Result,
} from "../../types";
import {
  Heading,
  Loading,
  ErrorBox,
  Empty,
  roleName,
  score,
  tierNames,
} from "../../components/Common";
function rankTier(r: RankLookup) {
  if (!r.tier) return r.source === "live" ? "등급 없음" : "—";
  return `${tierNames[r.tier] ?? r.tier} ${r.division ?? ""}`.trim();
}
function rankSource(r: RankLookup) {
  if (r.source === "live")
    return r.tier ? "방금 조회" : "방금 조회 (기준값 50)";
  if (r.source === "saved" && r.observedAt)
    return `조회 실패 · ${new Date(r.observedAt).toLocaleString("ko-KR", {
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    })} 조회값 사용`;
  return "조회 실패 · 기준값 50 사용";
}
function RankLookups({
  lookups,
  members,
}: {
  lookups: RankLookup[];
  members: PublicMember[] | undefined;
}) {
  const live = lookups.filter((r) => r.source === "live").length;
  return (
    <section className="panel rank-lookups">
      <h3>
        솔로랭크 반영 · {lookups.length}명 중 {live}명 최신 조회
      </h3>
      {live < lookups.length && (
        <ul>
          {lookups.map((r) => (
            <li key={r.memberId}>
              <span>
                {members?.find((m) => m.id === r.memberId)?.displayName}
              </span>
              <span>{rankTier(r)}</span>
              <span>{rankSource(r)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="caption">
        내전 기록이 적은 참가자는 솔로랭크 등급으로 실력을 보정합니다. 등급을
        조회하지 못했거나 등급이 없으면 0~100점의 중간인 기준값 50에서 시작하고,
        내전 기록이 쌓일수록 실제 기록을 더 많이 반영합니다.
      </p>
    </section>
  );
}
/** "주", "부" or "그 외": how the recommended seat matches the member's positions. */
function seatFit(member: PublicMember | undefined, role: string) {
  if (member?.primaryRole === role)
    return { label: "주", className: "primary" };
  if (member?.secondaryRole === role)
    return { label: "부", className: "secondary" };
  return { label: "그 외", className: "other" };
}
/** The members page: each card opens the profile, and the box picks the member for a team. */
export function MemberBoard() {
  const members = useRemote<PublicMember[]>("/api/members");
  const [selected, setSelected] = useState<string[]>([]);
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  async function recommend() {
    setBusy(true);
    setError(undefined);
    setResult(undefined);
    try {
      setResult(
        await api<Result>("/api/teams/recommend", "POST", {
          memberIds: selected,
        }),
      );
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Heading eyebrow="OUR PLAYERS" title="참가자">
        <span className="selection-count" aria-live="polite">
          {selected.length}
          <small> / 10명 선택</small>
        </span>
      </Heading>
      <ul className="lead lead-list">
        <li>이름을 누르면 참가자 기록을 볼 수 있습니다.</li>
        <li>
          오른쪽 상자로 10명을 고르면 두 팀의 실력이 비슷하도록 팀을 추천합니다.
          실력 차이가 크지 않은 조합 가운데 주·부 포지션을 맡는 사람이 많은
          조합을 먼저 보여 줍니다.
        </li>
      </ul>
      <MemberCardLegend />
      {members.loading ? (
        <Loading />
      ) : members.error ? (
        <ErrorBox error={members.error} retry={members.reload} />
      ) : !members.data?.length ? (
        <Empty />
      ) : (
        <div className="member-grid">
          {members.data.map((m) => {
            const picked = selected.includes(m.id);
            return (
              <MemberCard
                key={m.id}
                member={m}
                className={picked ? "selected" : ""}
                name={
                  <a className="member-link" href={"/members/" + m.id}>
                    {m.displayName}
                  </a>
                }
                rank={{
                  tier: m.rankTier,
                  division: m.rankDivision,
                  unranked: m.unranked,
                }}
                action={
                  m.active && (
                    <label className="member-pick">
                      <input
                        type="checkbox"
                        aria-label={`${m.displayName} 팀 추천에 선택`}
                        checked={picked}
                        disabled={busy || (selected.length === 10 && !picked)}
                        onChange={(e) => {
                          setSelected(
                            e.target.checked
                              ? [...selected, m.id]
                              : selected.filter((id) => id !== m.id),
                          );
                          setResult(undefined);
                        }}
                      />
                      선택
                    </label>
                  )
                }
              />
            );
          })}
        </div>
      )}
      <div className="action-row team-actions">
        <button disabled={selected.length !== 10 || busy} onClick={recommend}>
          {busy ? "팀을 계산하는 중…" : "팀 추천 받기"}
        </button>
        <button
          className="secondary"
          disabled={busy || !selected.length}
          onClick={() => {
            setSelected([]);
            setResult(undefined);
          }}
        >
          선택 초기화
        </button>
      </div>
      {error !== undefined && <ErrorBox error={error} retry={recommend} />}
      {result && (
        <section aria-live="polite">
          <h2 className="section-title">
            추천 결과{" "}
            <span className="subtle">{result.candidates.length}개</span>
          </h2>
          {result.reason && <Empty>{result.reason}</Empty>}
          <div className="candidate-grid">
            {result.candidates.map((c, i) => (
              <article className="panel candidate" key={i}>
                <div className="panel-heading">
                  <h3>후보 {i + 1}</h3>
                  <span className="badge cyan">
                    팀 합 차이 {score(c.skillDifference)}
                  </span>
                </div>
                <div className="two-columns">
                  {[c.teamA, c.teamB].map((team, t) => (
                    <div key={t}>
                      <h4>{t === 0 ? "A팀" : "B팀"}</h4>
                      {team.map((s) => {
                        const member = members.data?.find(
                          (m) => m.id === s.memberId,
                        );
                        const fit = seatFit(member, s.role);
                        return (
                          <div className="team-seat" key={s.memberId}>
                            <span className="role">{roleName[s.role]}</span>
                            <MemberAvatar member={member} />
                            <a href={"/members/" + s.memberId}>
                              {member?.displayName}
                            </a>
                            <span
                              className={"seat-fit " + fit.className}
                              title={
                                fit.label === "그 외"
                                  ? "주·부 포지션이 아닌 자리"
                                  : `${fit.label} 포지션`
                              }
                            >
                              {fit.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
          <p className="caption">
            팀 합 차이는 두 팀의 포지션별 실력 점수를 각각 더한 값의 차이입니다.
            한 사람의 실력은 0~100점이며, 차이가 0에 가까울수록 두 팀의 실력이
            비슷합니다. 가장 균형 잡힌 구성보다 차이가 5 이내로 큰 구성 가운데
            주·부 포지션이 아닌 자리(그 외)가 적은 순서로 서로 다른 선수 구성을
            최대 3개 제공합니다. 실제 경기 포지션은 등록 때 별도로 확인합니다.
          </p>
          <RankLookups lookups={result.rankLookups} members={members.data} />
        </section>
      )}
    </>
  );
}
