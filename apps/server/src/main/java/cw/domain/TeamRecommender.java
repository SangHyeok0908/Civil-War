package cw.domain;

import cw.contracts.ApiException;
import cw.contracts.EvaluationContracts.RoleSkill;
import cw.contracts.EvaluationContracts.TeamCandidate;
import cw.contracts.EvaluationContracts.TeamRecommendation;
import cw.contracts.EvaluationContracts.TeamSeat;
import cw.contracts.MemberContracts.Member;
import cw.contracts.Role;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class TeamRecommender {
    private static final int TEAM_SIZE = 5;
    private static final int MATCH_SIZE = 2 * TEAM_SIZE;
    private static final int MAX_RECOMMENDATIONS = 3;

    private record Assignment(
            List<TeamSeat> seats, double skill, int preferenceCost, String signature) {}

    private record Candidate(TeamCandidate value, int preferenceCost, String signature) {}

    /** Within the tolerance, fewer players away from their positions comes before balance. */
    private static final Comparator<Candidate> CANDIDATE_ORDER =
            Comparator.comparingInt(Candidate::preferenceCost)
                    .thenComparingDouble(candidate -> candidate.value().skillDifference())
                    .thenComparing(Candidate::signature);

    private record Partition(List<Assignment> teamA, List<Assignment> teamB) {}

    public static List<Integer> partitions() {
        List<Integer> result = new ArrayList<>();

        // Keep the first member on team A so swapping the teams does not duplicate a roster.
        for (int mask = 1; mask < (1 << MATCH_SIZE); mask += 2) {
            if (Integer.bitCount(mask) == TEAM_SIZE) {
                result.add(mask);
            }
        }

        return List.copyOf(result);
    }

    public TeamRecommendation recommend(
            List<Member> selected, List<RoleSkill> skills, long revision, double tolerance) {
        validateMembers(selected);

        List<Member> members = selected.stream().sorted(Comparator.comparing(Member::id)).toList();
        Map<String, Map<Role, Double>> skillsByMember = indexRoleSkills(members, skills);

        // Every member may take every position, so each team has 5! assignments per roster.
        List<Partition> partitions = new ArrayList<>();
        double bestDifference = Double.POSITIVE_INFINITY;

        for (int mask : partitions()) {
            Partition partition = partition(members, skillsByMember, mask);
            partitions.add(partition);

            for (Assignment teamA : partition.teamA()) {
                for (Assignment teamB : partition.teamB()) {
                    bestDifference =
                            Math.min(bestDifference, Math.abs(teamA.skill() - teamB.skill()));
                }
            }
        }

        double limit = bestDifference + tolerance;
        List<Candidate> candidates = new ArrayList<>();

        for (Partition partition : partitions) {
            Candidate candidate = bestCandidateWithin(partition, limit);

            if (candidate != null) {
                candidates.add(candidate);
            }
        }

        candidates.sort(CANDIDATE_ORDER);

        return new TeamRecommendation(
                candidates.stream().limit(MAX_RECOMMENDATIONS).map(Candidate::value).toList(),
                null,
                revision,
                List.of());
    }

    private void validateMembers(List<Member> selected) {
        if (selected.size() != MATCH_SIZE
                || selected.stream().map(Member::id).distinct().count() != MATCH_SIZE
                || selected.stream().anyMatch(member -> !member.active())) {
            throw new ApiException(422, "INVALID_TEAM_MEMBERS");
        }
    }

    private Map<String, Map<Role, Double>> indexRoleSkills(
            List<Member> members, List<RoleSkill> skills) {
        Map<String, Map<Role, Double>> skillsByMember = new HashMap<>();

        for (RoleSkill skill : skills) {
            skillsByMember
                    .computeIfAbsent(skill.memberId(), id -> new EnumMap<>(Role.class))
                    .put(skill.role(), skill.value());
        }

        for (Member member : members) {
            if (!skillsByMember.containsKey(member.id())
                    || skillsByMember.get(member.id()).size() != TEAM_SIZE) {
                throw new IllegalArgumentException("Missing generation role skills");
            }
        }

        return skillsByMember;
    }

    private Partition partition(
            List<Member> members, Map<String, Map<Role, Double>> skillsByMember, int mask) {
        List<Member> teamA = new ArrayList<>();
        List<Member> teamB = new ArrayList<>();

        for (int index = 0; index < MATCH_SIZE; index++) {
            if ((mask & (1 << index)) != 0) {
                teamA.add(members.get(index));
            } else {
                teamB.add(members.get(index));
            }
        }

        return new Partition(
                assignments(teamA, skillsByMember), assignments(teamB, skillsByMember));
    }

    /** The roster's first assignment pair, in candidate order, whose difference is in range. */
    private Candidate bestCandidateWithin(Partition partition, double limit) {
        Candidate best = null;

        for (Assignment teamA : partition.teamA()) {
            for (Assignment teamB : partition.teamB()) {
                double difference = Math.abs(teamA.skill() - teamB.skill());
                int preferenceCost = teamA.preferenceCost() + teamB.preferenceCost();

                // Skip out-of-range and worse scalar priorities before building the signature.
                if (difference > limit
                        || (best != null
                                && (preferenceCost > best.preferenceCost()
                                        || (preferenceCost == best.preferenceCost()
                                                && difference > best.value().skillDifference())))) {
                    continue;
                }

                Candidate candidate =
                        new Candidate(
                                new TeamCandidate(teamA.seats(), teamB.seats(), difference),
                                preferenceCost,
                                teamA.signature() + "|" + teamB.signature());

                if (best == null || CANDIDATE_ORDER.compare(candidate, best) < 0) {
                    best = candidate;
                }
            }
        }

        return best;
    }

    private List<Assignment> assignments(
            List<Member> team, Map<String, Map<Role, Double>> skillsByMember) {
        List<Assignment> result = new ArrayList<>();
        assign(team, skillsByMember, 0, 0, new ArrayList<>(), 0, 0, result);

        return result;
    }

    private void assign(
            List<Member> team,
            Map<String, Map<Role, Double>> skillsByMember,
            int roleIndex,
            int usedMemberMask,
            List<TeamSeat> seats,
            double skill,
            int preferenceCost,
            List<Assignment> result) {
        if (roleIndex == TEAM_SIZE) {
            List<TeamSeat> assignedSeats = List.copyOf(seats);
            result.add(
                    new Assignment(
                            assignedSeats,
                            skill,
                            preferenceCost,
                            assignedSeats.stream()
                                    .map(TeamSeat::memberId)
                                    .reduce(
                                            "",
                                            (signature, memberId) -> signature + "," + memberId)));

            return;
        }

        Role role = Role.values()[roleIndex];

        for (int index = 0; index < TEAM_SIZE; index++) {
            Member member = team.get(index);

            if ((usedMemberMask & (1 << index)) == 0) {
                seats.add(new TeamSeat(member.id(), role));
                assign(
                        team,
                        skillsByMember,
                        roleIndex + 1,
                        usedMemberMask | (1 << index),
                        seats,
                        skill + skillsByMember.get(member.id()).get(role),
                        preferenceCost + preferenceCost(member, role),
                        result);
                seats.removeLast();
            }
        }
    }

    private int preferenceCost(Member member, Role role) {
        if (member.primaryRole() == role) {
            return 0;
        }

        return member.secondaryRole() == role ? 1 : 2;
    }
}
