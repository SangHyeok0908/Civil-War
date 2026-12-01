package cw.members;

import cw.contracts.Role;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Reads the positions each member actually played in registered matches. Once a member has played
 * {@link #MIN_GAMES} registered matches, the most played position becomes the default primary
 * position and the next one the default secondary position.
 */
@Component
public class RoleHistory {
    public static final int MIN_GAMES = 3;

    public record Defaults(Role primaryRole, Role secondaryRole) {
        public static final Defaults NONE = new Defaults(null, null);
    }

    private record Played(Role role, long games, Timestamp lastPlayed) {}

    private static final String QUERY =
            "SELECT p.member_id, p.role, count(*) AS games, max(m.started_at) AS last_played"
                    + " FROM match_participants p JOIN matches m ON m.id = p.match_id"
                    + " WHERE m.state = 'registered' AND p.member_id IS NOT NULL AND p.role IS NOT"
                    + " NULL";

    private final JdbcTemplate jdbc;

    public RoleHistory(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Map<String, Defaults> all() {
        return defaults(jdbc.query(QUERY + " GROUP BY p.member_id, p.role", this::row));
    }

    public Defaults of(String memberId) {
        return defaults(
                        jdbc.query(
                                QUERY + " AND p.member_id = ? GROUP BY p.member_id, p.role",
                                this::row,
                                memberId))
                .getOrDefault(memberId, Defaults.NONE);
    }

    private Map.Entry<String, Played> row(ResultSet rs, int index) throws SQLException {
        return Map.entry(
                rs.getString("member_id"),
                new Played(
                        Role.valueOf(rs.getString("role")),
                        rs.getLong("games"),
                        rs.getTimestamp("last_played")));
    }

    private static Map<String, Defaults> defaults(List<Map.Entry<String, Played>> rows) {
        Map<String, List<Played>> byMember = new HashMap<>();
        rows.forEach(
                e ->
                        byMember.computeIfAbsent(e.getKey(), k -> new ArrayList<>())
                                .add(e.getValue()));
        Map<String, Defaults> result = new HashMap<>();
        byMember.forEach(
                (memberId, played) -> {
                    if (played.stream().mapToLong(Played::games).sum() < MIN_GAMES) {
                        return;
                    }
                    // More games first; a tie goes to the position played more recently.
                    played.sort(
                            Comparator.comparingLong(Played::games)
                                    .thenComparing(Played::lastPlayed)
                                    .reversed()
                                    .thenComparing(Played::role));
                    result.put(
                            memberId,
                            new Defaults(
                                    played.get(0).role(),
                                    played.size() > 1 ? played.get(1).role() : null));
                });
        return result;
    }
}
