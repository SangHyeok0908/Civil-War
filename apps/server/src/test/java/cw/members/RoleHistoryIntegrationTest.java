package cw.members;

import static org.assertj.core.api.Assertions.*;

import cw.contracts.MatchContracts.ConfirmationInput;
import cw.contracts.MatchContracts.IngestMatchInput;
import cw.contracts.MemberContracts.Member;
import cw.contracts.MemberContracts.PublicMember;
import cw.contracts.Role;
import cw.matches.AdminMatchService;
import cw.support.DatabaseTestSupport;
import java.util.List;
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
                "update members set allowed_roles='', primary_role=null, secondary_role=null where id='member-1'");
        register(1, false);
        register(2, true);
        // Two games are not enough, and a canceled game never counts.
        admin.cancel(register(3, false));
        assertThat(service.get("member-1").historyPrimaryRole()).isNull();
        assertThat(publicMember("member-1").rolesFromHistory()).isFalse();
        assertThat(publicMember("member-1").allowedRoles()).isEmpty();

        register(4, false);
        Member stored = service.get("member-1");
        assertThat(stored.primaryRole()).isNull();
        assertThat(stored.allowedRoles()).isEmpty();
        assertThat(stored.historyPrimaryRole()).isEqualTo(Role.TOP);
        assertThat(stored.historySecondaryRole()).isEqualTo(Role.UTILITY);

        PublicMember shown = publicMember("member-1");
        assertThat(shown.primaryRole()).isEqualTo(Role.TOP);
        assertThat(shown.secondaryRole()).isEqualTo(Role.UTILITY);
        assertThat(shown.allowedRoles()).containsExactly(Role.TOP, Role.UTILITY);
        assertThat(shown.rolesFromHistory()).isTrue();

        // The owner's own choice always wins over the history default.
        service.patch(
                "member-2",
                json.readTree(
                        "{\"primaryRole\":\"MIDDLE\",\"allowedRoles\":[\"MIDDLE\",\"BOTTOM\"]}"));
        PublicMember chosen = publicMember("member-2");
        assertThat(chosen.primaryRole()).isEqualTo(Role.MIDDLE);
        assertThat(chosen.secondaryRole()).isEqualTo(Role.BOTTOM);
        assertThat(chosen.allowedRoles()).containsExactly(Role.MIDDLE, Role.BOTTOM);
        assertThat(service.get("member-2").secondaryRole()).isNull();
    }

    @Test
    void historyRolesOutsideAllowedPositionsAreSkipped() {
        Member m =
                new Member(
                                "m",
                                null,
                                "R#1",
                                "R#1",
                                true,
                                null,
                                Role.TOP,
                                List.of(Role.TOP, Role.MIDDLE),
                                50,
                                1)
                        .withHistoryRoles();
        assertThat(m.primaryRole()).isNull();
        Member withHistory =
                new Member(
                                "m",
                                null,
                                "R#1",
                                "R#1",
                                true,
                                null,
                                Role.TOP,
                                List.of(Role.TOP, Role.MIDDLE),
                                50,
                                1,
                                null,
                                "unavailable",
                                null,
                                null,
                                null,
                                null,
                                Role.TOP,
                                Role.JUNGLE)
                        .withHistoryRoles();
        // TOP is already the secondary choice and JUNGLE is not allowed, so nothing is filled.
        assertThat(withHistory.primaryRole()).isNull();
        assertThat(withHistory.secondaryRole()).isEqualTo(Role.TOP);
        assertThat(withHistory.usesHistoryRoles()).isFalse();
    }
}
