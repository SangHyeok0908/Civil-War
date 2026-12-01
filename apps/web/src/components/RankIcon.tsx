import { tierNames } from "./Common";

/** Apex tiers have a single division, so "마스터 I" would only add noise. */
const apex = new Set(["MASTER", "GRANDMASTER", "CHALLENGER"]);

export interface RankIconProps {
  tier?: string | null;
  division?: string | null;
  unranked?: boolean;
  /** The last lookup failed and this is the previous successful tier. */
  stale?: boolean;
}

/** "골드 II", or "솔로랭크 등급 없음"; null when nothing is known yet. */
export function rankLabel({ tier, division, unranked }: RankIconProps) {
  if (tier && tierNames[tier])
    return `${tierNames[tier]}${division && !apex.has(tier) ? " " + division : ""}`;
  return unranked ? "솔로랭크 등급 없음" : null;
}

/**
 * The game client's small tier crest, served from /rank/ so the image policy
 * stays same-origin. Nothing is shown before the first lookup.
 */
export function RankIcon(props: RankIconProps) {
  const label = rankLabel(props);
  if (!label) return null;
  const file = props.tier && tierNames[props.tier] ? props.tier : "UNRANKED";
  const title = props.stale ? `${label} · 최근 조회값` : label;
  return (
    <img
      className="rank-icon"
      data-testid="rank-icon"
      src={`/rank/${file.toLowerCase()}.svg`}
      width="20"
      height="20"
      alt={title}
      title={title}
    />
  );
}
