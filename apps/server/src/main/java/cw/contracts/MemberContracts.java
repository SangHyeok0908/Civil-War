package cw.contracts;

import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.stream.Stream;

/**
 * Internal/member-owner and public contracts stay separate to prevent accidental identity leakage.
 */
public final class MemberContracts {
    private MemberContracts() {}

    public record Member(
            String id,
            String puuid,
            String riotId,
            String displayName,
            boolean active,
            Role primaryRole,
            Role secondaryRole,
            int seedSkill,
            long profileRevision,
            Double teamSeed,
            String rankStatus,
            String rankTier,
            String rankDivision,
            Instant rankObservedAt,
            Integer profileIconId,
            Role historyPrimaryRole,
            Role historySecondaryRole) {
        public Member(
                String id,
                String puuid,
                String riotId,
                String displayName,
                boolean active,
                Role primaryRole,
                Role secondaryRole,
                int seedSkill,
                long profileRevision) {
            this(
                    id,
                    puuid,
                    riotId,
                    displayName,
                    active,
                    primaryRole,
                    secondaryRole,
                    seedSkill,
                    profileRevision,
                    null,
                    "unavailable",
                    null,
                    null,
                    null,
                    null,
                    null,
                    null);
        }

        /** True when a position is missing and the match history can supply it. */
        public boolean usesHistoryRoles() {
            return !withHistoryRoles().equals(this);
        }

        /**
         * Fills the positions the owner left empty from the match history. Owner choices always
         * win, and a played position the owner already chose is not repeated.
         */
        public Member withHistoryRoles() {
            List<Role> history =
                    Stream.of(historyPrimaryRole, historySecondaryRole)
                            .filter(Objects::nonNull)
                            .toList();
            Role primary =
                    primaryRole != null
                            ? primaryRole
                            : history.stream()
                                    .filter(r -> r != secondaryRole)
                                    .findFirst()
                                    .orElse(null);
            Role secondary =
                    secondaryRole != null
                            ? secondaryRole
                            : history.stream().filter(r -> r != primary).findFirst().orElse(null);
            return new Member(
                    id,
                    puuid,
                    riotId,
                    displayName,
                    active,
                    primary,
                    secondary,
                    seedSkill,
                    profileRevision,
                    teamSeed,
                    rankStatus,
                    rankTier,
                    rankDivision,
                    rankObservedAt,
                    profileIconId,
                    historyPrimaryRole,
                    historySecondaryRole);
        }
    }

    public record PublicMember(
            String id,
            String displayName,
            boolean active,
            Role primaryRole,
            Role secondaryRole,
            Integer profileIconId,
            // True when some of the positions above come from the match history.
            boolean rolesFromHistory,
            // The last stored solo rank; null before the first lookup or when unranked.
            String rankTier,
            String rankDivision,
            // True when the last stored lookup found no solo rank.
            boolean unranked) {}
}
