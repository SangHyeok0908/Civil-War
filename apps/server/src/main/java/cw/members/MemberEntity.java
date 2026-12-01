package cw.members;

import cw.contracts.Role;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "members")
public class MemberEntity {
    @Id public String id;

    public String accountId;
    public String puuid;

    public String riotId;
    public String displayName;
    public boolean active;

    @Enumerated(EnumType.STRING)
    public Role primaryRole;

    @Enumerated(EnumType.STRING)
    public Role secondaryRole;

    /** Unused since allowed positions were removed on 2026-12-01; the column is kept. */
    public String allowedRoles;

    public int seedSkill;
    public long profileRevision;
}
