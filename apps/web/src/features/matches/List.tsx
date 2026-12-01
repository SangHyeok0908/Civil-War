import { useState, useRef } from "react";
import { Pagination } from "../../../../../packages/ui/Pagination";
import { useRemote } from "../../api";
import type { MatchPage, PublicMember } from "../../types";
import {
  Heading,
  Loading,
  ErrorBox,
  Empty,
  kst,
  shortPatch,
} from "../../components/Common";
import { ChampionItemIcon } from "../../components/ChampionItemIcon";
import { MemberSearch } from "./MemberSearch";
export function MatchList({
  memberId,
  embedded = false,
}: {
  memberId?: string;
  embedded?: boolean;
}) {
  const start = useRef<HTMLElement>(null);
  const showStart = () => {
    start.current?.focus({ preventScroll: true });
    start.current?.scrollIntoView({ block: "start" });
  };
  const [filter, setFilter] = useState({ memberId: memberId || "" });
  const [cursor, setCursor] = useState("");
  const [previous, setPrevious] = useState<string[]>([]);
  const members = useRemote<PublicMember[]>("/api/members");
  const params = new URLSearchParams({ limit: "10" });
  Object.entries(filter).forEach(([k, v]) => {
    if (v) params.set(k, v);
  });
  if (cursor) params.set("cursor", cursor);
  const result = useRemote<MatchPage>("/api/matches?" + params);
  const change = (key: string, value: string) => {
    setFilter({ ...filter, [key]: value });
    setCursor("");
    setPrevious([]);
  };
  return (
    <section
      ref={start}
      tabIndex={-1}
      aria-label={embedded ? "참가 경기" : "경기 기록"}
    >
      {!embedded && (
        <Heading eyebrow="MATCH HISTORY" title="경기 기록">
          <span className="subtle">확정된 내전만 공개됩니다</span>
        </Heading>
      )}
      {!memberId && (
        <div className="match-toolbar">
          <MemberSearch
            members={members.data || []}
            value={filter.memberId}
            onChange={(id) => change("memberId", id)}
            disabled={!members.data}
          />
        </div>
      )}
      {result.loading ? (
        <Loading />
      ) : result.error ? (
        <ErrorBox error={result.error} retry={result.reload} />
      ) : !result.data?.items.length ? (
        <Empty />
      ) : (
        <div className="match-list">
          {result.data.items.map((m) => (
            <article className="match-card" key={m.matchKey}>
              <div className="match-meta">
                <a
                  className="match-link"
                  href={"/matches/" + encodeURIComponent(m.matchKey)}
                >
                  {kst(m.startedAtUtc)}
                </a>
                <small>
                  {Math.floor(m.durationSeconds / 60)}분{" "}
                  {m.durationSeconds % 60}초 · 패치 {shortPatch(m.patch)}
                </small>
                {m.evaluationStatus !== "ready" && (
                  <span className="badge amber">점수 계산 중</span>
                )}
              </div>
              <div className="roster-preview">
                {[100, 200].map((team) => (
                  <div key={team} className="preview-team">
                    <strong
                      className={
                        m.participants.find((p) => p.teamId === team)?.win
                          ? "victory"
                          : "defeat"
                      }
                    >
                      {m.participants.find((p) => p.teamId === team)?.win
                        ? "승리"
                        : "패배"}
                    </strong>
                    {m.participants
                      .filter((p) => p.teamId === team)
                      .map((p) => (
                        <a
                          key={p.playerId}
                          className={
                            !memberId && p.memberId === filter.memberId
                              ? "selected"
                              : undefined
                          }
                          href={
                            p.memberId ? "/members/" + p.memberId : undefined
                          }
                          title={p.displayName}
                        >
                          <ChampionItemIcon id={p.championId} />
                          <small>{p.displayName}</small>
                        </a>
                      ))}
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}
      <Pagination
        page={previous.length + 1}
        canPrevious={previous.length > 0}
        canNext={!!result.data?.nextCursor}
        busy={result.loading}
        previous={() => {
          showStart();
          setCursor(previous.at(-1) || "");
          setPrevious(previous.slice(0, -1));
        }}
        next={() => {
          showStart();
          setPrevious([...previous, cursor]);
          setCursor(result.data?.nextCursor || "");
        }}
      />
    </section>
  );
}
