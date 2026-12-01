import type { Role, Participant } from "../../../packages/contracts/src";
export type { Role };
export interface PublicMember {
  id: string;
  displayName: string;
  active: boolean;
  primaryRole: Role | null;
  secondaryRole: Role | null;
  profileIconId?: number | null;
  /** Public only: some positions above come from the match history. */
  rolesFromHistory?: boolean;
  /** The last stored solo rank; null before the first lookup or when unranked. */
  rankTier?: string | null;
  rankDivision?: string | null;
  /** Public only: the last stored lookup found no solo rank. */
  unranked?: boolean;
}
export interface AdminMember extends PublicMember {
  /** Most played positions once the member has three registered games. */
  historyPrimaryRole: Role | null;
  historySecondaryRole: Role | null;
  puuid: string | null;
  riotId: string;
  seedSkill: number;
  profileRevision: number;
  teamSeed: number;
  rankStatus: string;
  rankTier: string | null;
  rankDivision: string | null;
  rankObservedAt: string | null;
}
export interface PublicParticipant extends Omit<Participant, "puuid"> {
  playerId: string;
  memberId: string | null;
  displayName: string;
  role: Role;
}
export interface Score {
  matchKey: string;
  playerId: string;
  memberId: string | null;
  role: Role;
  scoringVersion: string;
  score: number;
  rank: number;
  breakdown: Record<string, number>;
}
export interface Match {
  matchKey: string;
  startedAtUtc: string;
  durationSeconds: number;
  patch: string;
  participants: PublicParticipant[];
  evaluationStatus: string;
  scoringVersion: string | null;
  sourceRevision: number;
  generationId: string | null;
  scores: Score[];
}
export interface MatchPage {
  items: Match[];
  nextCursor: string | null;
}
export interface RecordStats {
  games: number;
  wins: number;
  losses: number;
  kills: number;
  deaths: number;
  assists: number;
  kda: number | null;
  perfect: boolean;
}
export interface MemberStats extends RecordStats {
  memberId: string;
  adjustedScore: number | null;
  rank: number | null;
  status: string;
  winRate: number;
  byRole: Record<string, RecordStats>;
  byChampion: Record<string, RecordStats>;
}
export interface Rankings {
  status: string;
  generationId: string;
  sourceRevision: number;
  scoringVersion: string;
  members: { displayName: string; stats: MemberStats }[];
}
export interface Profile {
  member: PublicMember;
  stats: MemberStats;
  sourceRevision: number;
  scoringVersion: string;
}
export interface TeamSeat {
  memberId: string;
  role: Role;
}
export interface RankLookup {
  memberId: string;
  source: "live" | "saved" | "default";
  status: string;
  teamSeed: number;
  tier: string | null;
  division: string | null;
  observedAt: string | null;
}
export interface Recommendation {
  candidates: {
    teamA: TeamSeat[];
    teamB: TeamSeat[];
    skillDifference: number;
  }[];
  reason: string | null;
  sourceRevision: number;
  rankLookups: RankLookup[];
}
export interface Catalog {
  version: string;
  baseUrl: string;
  champions: Record<string, { name: string; image: string }>;
  items: Record<string, { name: string; image: string }>;
}
export interface Rules {
  id: string;
  algorithmVersion: string;
  weightsByRole: Record<Role, Record<string, number>>;
  metricMix: Record<string, number>;
  normalization: Record<string, number>;
  cumulativePrior: number;
}
