package cw.domain;

import static org.assertj.core.api.Assertions.*;

import cw.contracts.ApiException;
import cw.contracts.EvaluationContracts.GameScore;
import cw.contracts.EvaluationContracts.RoleSkill;
import cw.contracts.EvaluationContracts.TeamCandidate;
import cw.contracts.EvaluationContracts.TeamRecommendation;
import cw.contracts.EvaluationContracts.TeamSeat;
import cw.contracts.MemberContracts.Member;
import cw.contracts.Role;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

class TeamRecommenderTest {
    private static Map<String, Double> seeds(List<Member> members) {
        return members.stream()
                .filter(m -> m.teamSeed() != null)
                .collect(Collectors.toMap(Member::id, Member::teamSeed));
    }

    List<Member> players() {
        return ScoringServiceTest.members().subList(0, 10);
    }

    private static List<Member> withRoles(Role[] primary, Role[] secondary) {
        List<Member> ps = new ArrayList<>();

        for (int i = 0; i < 10; i++) {
            Member m = ScoringServiceTest.members().get(i);
            ps.add(
                    new Member(
                            m.id(),
                            m.puuid(),
                            m.riotId(),
                            m.displayName(),
                            true,
                            primary == null ? null : primary[i],
                            secondary == null ? null : secondary[i],
                            50,
                            1));
        }

        return ps;
    }

    private static Role seatRole(TeamCandidate candidate, String memberId) {
        return Stream.concat(candidate.teamA().stream(), candidate.teamB().stream())
                .filter(s -> s.memberId().equals(memberId))
                .findFirst()
                .orElseThrow()
                .role();
    }

    @Test
    void noPositionsStillRecommendsAtMostThreeDistinctRosters() {
        List<Member> ps = withRoles(null, null);
        TeamRecommendation result =
                new TeamRecommender()
                        .recommend(
                                ps,
                                new RoleSkillCalculator().calculate(ps, List.of(), seeds(ps)),
                                1,
                                5);
        assertThat(result.reason()).isNull();
        assertThat(result.candidates()).hasSize(3);

        Set<String> rosters = new HashSet<>();

        for (TeamCandidate c : result.candidates()) {
            assertThat(c.teamA()).hasSize(5);
            assertThat(c.teamB()).hasSize(5);
            rosters.add(c.teamA().stream().map(TeamSeat::memberId).sorted().toList().toString());
        }

        assertThat(rosters).hasSize(3);
    }

    @Test
    void preferenceWithinTolerance() {
        // Everyone has one primary position. m0 is far stronger off-role at JUNGLE, so the most
        // balanced split puts m0 there, yet a split with every player on the primary position is
        // within the five point tolerance and comes first.
        Role[] primary = new Role[10];

        for (int i = 0; i < 10; i++) {
            primary[i] = Role.values()[i % 5];
        }

        List<Member> ps = withRoles(primary, null);
        ArrayList<RoleSkill> skills =
                new ArrayList<>(new RoleSkillCalculator().calculate(ps, List.of(), seeds(ps)));
        skills.replaceAll(
                s ->
                        s.memberId().equals("m0") && s.role() == Role.TOP
                                ? new RoleSkill(s.memberId(), s.role(), 53, 0)
                                : s);

        TeamRecommendation result = new TeamRecommender().recommend(ps, skills, 1, 5);
        TeamCandidate first = result.candidates().getFirst();

        for (Member m : ps) {
            assertThat(seatRole(first, m.id())).isEqualTo(m.primaryRole());
        }

        assertThat(first.skillDifference()).isEqualTo(3.);
        assertThat(result.candidates())
                .allSatisfy(c -> assertThat(c.skillDifference()).isLessThanOrEqualTo(5.));
    }

    @Test
    void balanceBeyondTolerance() {
        Role[] primary = new Role[10];

        for (int i = 0; i < 10; i++) {
            primary[i] = Role.values()[i % 5];
        }

        List<Member> ps = withRoles(primary, null);
        ArrayList<RoleSkill> skills =
                new ArrayList<>(new RoleSkillCalculator().calculate(ps, List.of(), seeds(ps)));
        // m0's TOP is 40 points above everyone else, so every split with all players on their
        // primary position is 40 apart and the balanced off-role split comes first.
        skills.replaceAll(
                s ->
                        s.memberId().equals("m0") && s.role() == Role.TOP
                                ? new RoleSkill(s.memberId(), s.role(), 90, 0)
                                : s);

        TeamRecommendation result = new TeamRecommender().recommend(ps, skills, 1, 5);
        TeamCandidate first = result.candidates().getFirst();
        assertThat(first.skillDifference()).isZero();
        assertThat(seatRole(first, "m0")).isNotEqualTo(Role.TOP);
    }

    @Test
    void secondaryBeatsOffRoleInsideTolerance() {
        Role[] primary = new Role[10];
        Role[] secondary = new Role[10];

        for (int i = 0; i < 10; i++) {
            primary[i] = Role.values()[i % 5];
            secondary[i] = Role.values()[(i + 1) % 5];
        }

        List<Member> ps = withRoles(primary, secondary);
        TeamRecommendation result =
                new TeamRecommender()
                        .recommend(
                                ps,
                                new RoleSkillCalculator().calculate(ps, List.of(), seeds(ps)),
                                1,
                                5);

        // Equal skills: every candidate can keep all ten players on their primary position.
        for (TeamCandidate c : result.candidates()) {
            for (Member m : ps) {
                assertThat(seatRole(c, m.id())).isEqualTo(m.primaryRole());
            }
        }
    }

    @Test
    void duplicatesAndInactiveRejected() {
        ArrayList<Member> ps = new ArrayList<>(players());
        ps.set(9, ps.get(0));

        final ArrayList<Member> duplicate = ps;
        assertThatThrownBy(() -> new TeamRecommender().recommend(duplicate, List.of(), 1, 5))
                .isInstanceOf(ApiException.class);

        ps = new ArrayList<>(players());

        Member m = ps.get(9);
        ps.set(
                9,
                new Member(
                        m.id(),
                        m.puuid(),
                        m.riotId(),
                        m.displayName(),
                        false,
                        m.primaryRole(),
                        null,
                        50,
                        1));

        final ArrayList<Member> inactive = ps;
        assertThatThrownBy(() -> new TeamRecommender().recommend(inactive, List.of(), 1, 5))
                .isInstanceOf(ApiException.class);
    }

    @Test
    void allTenAllFiveRolesBenchmark126Partitions() {
        List<Member> ps = players();
        List<RoleSkill> skills = new RoleSkillCalculator().calculate(ps, List.of(), seeds(ps));
        long start = System.nanoTime();

        TeamRecommender recommender = new TeamRecommender();
        TeamRecommendation result = recommender.recommend(ps, skills, 1, 5);
        long ms = (System.nanoTime() - start) / 1_000_000;
        System.out.println(
                "TEAM_BENCHMARK all10/all5roles partitions="
                        + TeamRecommender.partitions().size()
                        + " elapsedMs="
                        + ms);
        assertThat(TeamRecommender.partitions()).hasSize(126);
        assertThat(result.candidates()).hasSize(3);
        assertThat(ms).isLessThan(2000);
        assertThat(result)
                .isEqualTo(recommender.recommend(new ArrayList<>(ps.reversed()), skills, 1, 5));
    }

    @Test
    void oneOrTwoOnly() {
        // Skills equal across positions, chosen so exactly one or two of the 126 rosters are
        // within five points of the most balanced one.
        Map<Integer, int[]> cases =
                Map.of(
                        1, new int[] {10, 80, 70, 5, 40, 0, 50, 5, 50, 10},
                        2, new int[] {30, 100, 80, 40, 60, 50, 40, 50, 5, 5});

        for (Map.Entry<Integer, int[]> entry : cases.entrySet()) {
            List<Member> ps = withRoles(null, null);
            List<RoleSkill> skills = new ArrayList<>();

            for (int i = 0; i < 10; i++) {
                for (Role role : Role.values()) {
                    skills.add(new RoleSkill(ps.get(i).id(), role, entry.getValue()[i], 0));
                }
            }

            TeamRecommendation result = new TeamRecommender().recommend(ps, skills, 1, 5);
            assertThat(result.candidates()).hasSize(entry.getKey());
        }
    }

    @Test
    void roleSkillPrior() {
        Member m = players().get(0);
        List<RoleSkill> skills =
                new RoleSkillCalculator()
                        .calculate(
                                List.of(m),
                                List.of(new GameScore("x", m.id(), Role.TOP, "v", 80, 1, Map.of())),
                                Map.of());
        assertThat(
                        skills.stream()
                                .filter(s -> s.role() == Role.TOP)
                                .findFirst()
                                .orElseThrow()
                                .value())
                .isEqualTo(55.);
        assertThat(
                        skills.stream()
                                .filter(s -> s.role() == Role.JUNGLE)
                                .findFirst()
                                .orElseThrow()
                                .value())
                .isEqualTo(50.);
    }
}
