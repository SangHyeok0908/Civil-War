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
            List<Role> allowedRoles,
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
                List<Role> allowedRoles,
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
                    allowedRoles,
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
         * win, and a history position outside the owner's allowed positions is not used.
         */
        public Member withHistoryRoles() {
            List<Role> history =
                    Stream.of(historyPrimaryRole, historySecondaryRole)
                            .filter(Objects::nonNull)
                            .toList();
            List<Role> allowed =
                    allowedRoles.isEmpty() ? history.stream().sorted().toList() : allowedRoles;
            List<Role> candidates = history.stream().filter(allowed::contains).toList();
            Role primary =
                    primaryRole != null
                            ? primaryRole
                            : candidates.stream()
                                    .filter(r -> r != secondaryRole)
                                    .findFirst()
                                    .orElse(null);
            Role secondary =
                    secondaryRole != null
                            ? secondaryRole
                            : candidates.stream()
                                    .filter(r -> r != primary)
                                    .findFirst()
                                    .orElse(null);
            return new Member(
                    id,
                    puuid,
                    riotId,
                    displayName,
                    active,
                    primary,
                    secondary,
                    allowed,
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
            List<Role> allowedRoles,
            Integer profileIconId,
            // True when some of the positions above come from the match history.
            boolean rolesFromHistory) {}
}
