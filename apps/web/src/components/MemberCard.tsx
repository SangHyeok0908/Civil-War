import type { ReactNode } from "react";
import type { PublicMember } from "../types";
import { roleName } from "./Common";
import { MemberAvatar } from "./MemberAvatar";
import { RankIcon, type RankIconProps } from "./RankIcon";

/**
 * One member as both the members page and the admin page show it: the name with
 * the solo rank crest, then the main and sub position. A tinted card means some
 * of those positions come from the match history rather than the owner.
 */
export function MemberCard({
  member: m,
  name,
  level = 2,
  rank,
  note,
  action,
  className = "",
  children,
}: {
  member: PublicMember;
  /** The heading content; defaults to the display name. */
  name?: ReactNode;
  level?: 2 | 3;
  rank: RankIconProps;
  /** A line the reader may need to act on, such as an account link problem. */
  note?: ReactNode;
  /** The page's own control on the right: a selection box or an edit button. */
  action?: ReactNode;
  className?: string;
  /** Shown below the card's row, such as the admin editor. */
  children?: ReactNode;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  const fromHistory = !!m.rolesFromHistory;
  return (
    <article
      className={
        "member-card" + (fromHistory ? " from-history" : "") + " " + className
      }
    >
      <div className="member-card-row">
        <MemberAvatar member={m} decorative />
        <div className="member-card-body">
          <Heading className="member-name">
            {name ?? m.displayName}
            <RankIcon {...rank} />
          </Heading>
          <dl className="member-roles">
            <div>
              <dt>주 포지션</dt>
              <dd>{m.primaryRole ? roleName[m.primaryRole] : "미지정"}</dd>
            </div>
            <div>
              <dt>부 포지션</dt>
              <dd>{m.secondaryRole ? roleName[m.secondaryRole] : "미지정"}</dd>
            </div>
          </dl>
          {fromHistory && (
            <span className="sr-only">포지션은 내전 기록 기준입니다.</span>
          )}
          {note && <p className="member-note">{note}</p>}
        </div>
        <div className="member-card-action">
          {!m.active && <span className="badge">팀 추천 제외</span>}
          {action}
        </div>
      </div>
      {children}
    </article>
  );
}

/** The colour key above a member list. */
export function MemberCardLegend() {
  return (
    <p className="member-legend">
      <span className="member-legend-swatch" aria-hidden="true" />
      파란 배경은 주·부 포지션을 운영자가 정하지 않아 내전 기록(3경기 이상)에서
      가장 많이 맡은 포지션으로 정한 참가자입니다.
    </p>
  );
}
