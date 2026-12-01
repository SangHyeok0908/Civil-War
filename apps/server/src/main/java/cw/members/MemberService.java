package cw.members;

import cw.accounts.AccountLinkService;
import cw.accounts.PlayerAccountEntity;
import cw.contracts.AccountContracts;
import cw.contracts.AccountContracts.RankSeedSnapshot;
import cw.contracts.ApiException;
import cw.contracts.MemberContracts.Member;
import cw.contracts.MemberContracts.PublicMember;
import cw.contracts.Role;
import cw.db.MutationCoordinator;
import cw.db.ServiceState;
import cw.riot.MemberProfileService;
import cw.riot.SoloRankService;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
@Transactional(readOnly = true)
public class MemberService {
    private final MemberRepository members;
    private final MutationCoordinator mutations;
    private final JsonMapper json;
    private final AccountLinkService links;
    private final GuestPromotionService promotion;
    private final SoloRankService ranks;
    private final MemberProfileService profiles;
    private final RoleHistory history;

    public MemberService(
            MemberRepository members,
            MutationCoordinator mutations,
            JsonMapper json,
            AccountLinkService links,
            GuestPromotionService promotion,
            SoloRankService ranks,
            MemberProfileService profiles,
            RoleHistory history) {
        this.members = members;
        this.mutations = mutations;
        this.json = json;
        this.links = links;
        this.promotion = promotion;
        this.ranks = ranks;
        this.profiles = profiles;
        this.history = history;
    }

    public Member view(MemberEntity m) {
        return view(m, history.of(m.id));
    }

    private Member view(MemberEntity m, RoleHistory.Defaults played) {
        RankSeedSnapshot rank = ranks.snapshot(m.accountId);
        return new Member(
                m.id,
                m.puuid,
                m.riotId,
                m.displayName,
                m.active,
                m.primaryRole,
                m.secondaryRole,
                m.seedSkill,
                m.profileRevision,
                rank.teamSeed(),
                rank.status(),
                rank.tier(),
                rank.division(),
                rank.observedAt(),
                profiles.icon(m.id, m.riotId),
                played.primaryRole(),
                played.secondaryRole());
    }

    /** The public view shows the positions team recommendation uses, history defaults included. */
    private static PublicMember publicView(Member stored) {
        Member m = stored.withHistoryRoles();
        return new PublicMember(
                m.id(),
                m.displayName(),
                m.active(),
                m.primaryRole(),
                m.secondaryRole(),
                m.profileIconId(),
                stored.usesHistoryRoles(),
                m.rankTier(),
                m.rankTier() == null ? null : m.rankDivision(),
                m.rankTier() == null && "unranked".equals(m.rankStatus()));
    }

    public List<Member> list() {
        Map<String, RoleHistory.Defaults> played = history.all();
        return members.findAll(Sort.by("id")).stream()
                .map(m -> view(m, played.getOrDefault(m.id, RoleHistory.Defaults.NONE)))
                .toList();
    }

    public List<PublicMember> publicList() {
        return list().stream().map(MemberService::publicView).toList();
    }

    public Member get(String id) {
        return view(members.findById(id).orElseThrow(() -> new ApiException(404, "NOT_FOUND")));
    }

    @Transactional
    public Member create(JsonNode input) {
        ServiceState state = mutations.lock();
        validateFields(input, true);

        MemberEntity m = new MemberEntity();
        m.id = UUID.randomUUID().toString();
        m.riotId = AccountContracts.riotId(text(input, "riotId", 100));
        if (!members.findByRiotIdIgnoreCase(m.riotId).isEmpty()) {
            throw new ApiException(409, "CONFLICT");
        }
        PlayerAccountEntity account = links.prepareMember(m.riotId);
        m.accountId = account.id;
        m.puuid = account.lcuPuuid;
        m.displayName = m.riotId;
        m.active = true;
        // The column outlived the removed "allowed positions" setting and is no longer read.
        m.allowedRoles = "";
        m.seedSkill = 50;

        apply(m, input, true);

        if (m.puuid != null && members.findByPuuid(m.puuid).isPresent()) {
            throw new ApiException(409, "CONFLICT");
        }

        m.profileRevision = 1;

        members.saveAndFlush(m);
        promotion.linkHistory(m.accountId, m.id);
        mutations.changed(state);
        mutations.audit("member_created", "owner", m.id, "{}");

        return view(m);
    }

    @Transactional
    public Member patch(String id, JsonNode input) {
        ServiceState state = mutations.lock();
        validateFields(input, false);

        MemberEntity m = members.findById(id).orElseThrow(() -> new ApiException(404, "NOT_FOUND"));
        Member before = view(m);
        apply(m, input, false);

        Member after = view(m);

        if (!before.equals(after)) {
            boolean teamChanged =
                    before.active() != after.active()
                            || before.seedSkill() != after.seedSkill()
                            || before.primaryRole() != after.primaryRole()
                            || before.secondaryRole() != after.secondaryRole();
            m.profileRevision++;

            if (teamChanged) {
                mutations.changed(state);
            }

            mutations.audit(
                    "member_updated",
                    "owner",
                    m.id,
                    "{\"profileRevision\":" + m.profileRevision + "}");
        }

        return view(m);
    }

    private void apply(MemberEntity m, JsonNode input, boolean create) {
        if (input.has("riotId")) {
            String nextRiotId = AccountContracts.riotId(text(input, "riotId", 100));
            if (members.findByRiotIdIgnoreCase(nextRiotId).stream()
                    .anyMatch(other -> !other.id.equals(m.id))) {
                throw new ApiException(409, "CONFLICT");
            }
            m.riotId = nextRiotId;
            m.displayName = m.riotId;
        }

        if (input.has("active")) {
            if (!input.get("active").isBoolean()) {
                invalid();
            }

            m.active = input.get("active").asBoolean();
        }

        if (input.has("primaryRole")) {
            m.primaryRole = role(input.get("primaryRole"));
        }

        if (input.has("secondaryRole")) {
            m.secondaryRole = role(input.get("secondaryRole"));
        }

        if (m.primaryRole != null && m.primaryRole == m.secondaryRole) {
            invalid();
        }
    }

    private void validateFields(JsonNode input, boolean create) {
        if (input == null || !input.isObject()) {
            invalid();
        }

        Set<String> allowed =
                new HashSet<>(Set.of("riotId", "active", "primaryRole", "secondaryRole"));

        for (String name : input.propertyNames()) {
            if (!allowed.contains(name)) {
                invalid();
            }
        }
    }

    private static Role role(JsonNode value) {
        if (value.isNull()) {
            return null;
        }

        if (!value.isString()) {
            invalid();
        }

        try {
            return Role.valueOf(value.asString());
        } catch (IllegalArgumentException e) {
            invalid();
            return null;
        }
    }

    private static int seed(JsonNode value) {
        if (value == null
                || !value.isIntegralNumber()
                || !value.canConvertToInt()
                || value.asInt() < 0
                || value.asInt() > 100) {
            invalid();
        }

        return value.asInt();
    }

    private static String text(JsonNode input, String name, int max) {
        JsonNode n = input.get(name);

        if (n == null || !n.isString() || n.asString().isBlank() || n.asString().length() > max) {
            invalid();
        }

        return n.asString();
    }

    private static void invalid() {
        throw new ApiException(422, "INVALID_MEMBER");
    }
}
