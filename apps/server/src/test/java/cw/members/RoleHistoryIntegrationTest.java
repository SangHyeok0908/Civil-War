package cw.members;

import static org.assertj.core.api.Assertions.*;

import cw.contracts.MatchContracts.ConfirmationInput;
import cw.contracts.MatchContracts.IngestMatchInput;
import cw.contracts.MemberContracts.Member;
import cw.contracts.MemberContracts.PublicMember;
import cw.contracts.Role;
import cw.matches.AdminMatchService;
import cw.support.DatabaseTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import tools.jackson.databind.node.ObjectNode;

class RoleHistoryIntegrationTest extends DatabaseTestSupport {
    @Autowired MemberService service;
    @Autowired AdminMatchService admin;

    private String register(int game, boolean reverse) {
        ObjectNode raw = raw();
        raw.put("gameId", "90000000000000000000" + (10 + game));
        String key =
                ingest.ingestMatch(new IngestMatchInput(raw, "submission-" + game, 1), actor(1))
                        .matchKey();
        registration.registerMatch(
                new ConfirmationInput(key, roles(reverse), "confirm-" + game), actor(1));
        return key;
    }

    private PublicMember publicMember(String id) {
        return service.publicList().stream().filter(m -> m.id().equals(id)).findFirst().get();
    }

    @Test
    void threeRegisteredGamesFillEmptyPositionsFromHistory() throws Exception {
        jdbc.update(
                "update members set primary_role=null, secondary_role=null where id='member-1'");
        register(1, false);
        register(2, true);
        // Two games are not enough, and a canceled game never counts.
        admin.cancel(register(3, false));
        assertThat(service.get("member-1").historyPrimaryRole()).isNull();
        assertThat(publicMember("member-1").rolesFromHistory()).isFalse();

        register(4, false);
        Member stored = service.get("member-1");
        assertThat(stored.primaryRole()).isNull();
        assertThat(stored.historyPrimaryRole()).isEqualTo(Role.TOP);
        assertThat(stored.historySecondaryRole()).isEqualTo(Role.UTILITY);

        PublicMember shown = publicMember("member-1");
        assertThat(shown.primaryRole()).isEqualTo(Role.TOP);
        assertThat(shown.secondaryRole()).isEqualTo(Role.UTILITY);
        assertThat(shown.rolesFromHistory()).isTrue();

        // The owner's own choice always wins over the history default.
        service.patch("member-2", json.readTree("{\"primaryRole\":\"MIDDLE\"}"));
        PublicMember chosen = publicMember("member-2");
        assertThat(chosen.primaryRole()).isEqualTo(Role.MIDDLE);
        // The empty secondary position comes from the most played position other than MIDDLE.
        Member played = service.get("member-2");
        assertThat(chosen.secondaryRole())
                .isEqualTo(
                        played.historyPrimaryRole() == Role.MIDDLE
                                ? played.historySecondaryRole()
                                : played.historyPrimaryRole());
        assertThat(service.get("member-2").secondaryRole()).isNull();
    }

    @Test
    void publicListShowsOnlyTheStoredRankTierAndUnranked() {
        jdbc.update(
                "insert into solo_rank_snapshots(player_id,status,tier,division,seed_value,observed_at)"
                        + " values('member-1','ranked','GOLD','II',60,now())");
        jdbc.update(
                "insert into solo_rank_snapshots(player_id,status,seed_value,observed_at)"
                        + " values('member-2','unranked',50,now())");
        // A failed lookup keeps the last tier and still shows it.
        jdbc.update(
                "insert into solo_rank_snapshots(player_id,status,tier,division,seed_value,observed_at)"
                        + " values('member-3','timeout','DIAMOND','IV',80,now())");
        jdbc.update(
                "insert into solo_rank_snapshots(player_id,status,seed_value)"
                        + " values('member-4','not_found',50)");

        PublicMember gold = publicMember("member-1");
        assertThat(gold.rankTier()).isEqualTo("GOLD");
        assertThat(gold.rankDivision()).isEqualTo("II");
        assertThat(gold.unranked()).isFalse();
        PublicMember none = publicMember("member-2");
        assertThat(none.rankTier()).isNull();
        assertThat(none.unranked()).isTrue();
        assertThat(publicMember("member-3").rankTier()).isEqualTo("DIAMOND");
        PublicMember missing = publicMember("member-4");
        assertThat(missing.rankTier()).isNull();
        assertThat(missing.unranked()).isFalse();
        assertThat(publicMember("member-5").rankTier()).isNull();
        assertThat(publicMember("member-5").unranked()).isFalse();
    }

    @Test
    void historyFillsOnlyEmptyPositionsAndSkipsTheOwnersChoice() {
        Member m =
                new Member("m", null, "R#1", "R#1", true, null, Role.TOP, 50, 1).withHistoryRoles();
        assertThat(m.primaryRole()).isNull();
        Member played =
                new Member(
                        "m",
                        null,
                        "R#1",
                        "R#1",
                        true,
                        null,
                        Role.TOP,
                        50,
                        1,
                        null,
                        "unavailable",
                        null,
                        null,
                        null,
                        null,
                        Role.TOP,
                        Role.JUNGLE);
        Member withHistory = played.withHistoryRoles();
        // TOP is already the secondary choice, so the next played position becomes primary.
        assertThat(withHistory.primaryRole()).isEqualTo(Role.JUNGLE);
        assertThat(withHistory.secondaryRole()).isEqualTo(Role.TOP);
        assertThat(played.usesHistoryRoles()).isTrue();
    }
}
