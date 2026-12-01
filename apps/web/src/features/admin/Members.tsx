import { useState } from "react";
import { api, useRemote } from "../../api";
import { MemberCard, MemberCardLegend } from "../../components/MemberCard";
import type { AdminMember, Role } from "../../types";
import {
  roles,
  roleName,
  Loading,
  ErrorBox,
  Empty,
} from "../../components/Common";
/** Only problems the owner can fix stay as text; the rank itself is an icon. */
function accountNote(m: AdminMember) {
  if (!m.puuid) return "게임 계정 연결 확인 중";
  if (m.rankStatus === "conflict" || m.rankStatus === "not_found")
    return "Riot ID와 계정 연결 확인 필요";
  return undefined;
}
/**
 * The positions team recommendation uses, as the public list shows them: empty
 * owner choices filled from the match history without repeating a position.
 */
function withHistoryRoles(m: AdminMember) {
  const played = [m.historyPrimaryRole, m.historySecondaryRole].filter(
    (r): r is Role => !!r,
  );
  const primaryRole =
    m.primaryRole ?? played.find((r) => r !== m.secondaryRole) ?? null;
  const secondaryRole =
    m.secondaryRole ?? played.find((r) => r !== primaryRole) ?? null;
  return {
    ...m,
    primaryRole,
    secondaryRole,
    rolesFromHistory:
      primaryRole !== m.primaryRole || secondaryRole !== m.secondaryRole,
  };
}
/** "번게쥐 #KR1": the game name once, the tag dimmed, the display name only if it differs. */
function AdminName({ member: m }: { member: AdminMember }) {
  const hash = m.riotId.lastIndexOf("#");
  const game = hash > 0 ? m.riotId.slice(0, hash) : m.riotId;
  const tag = hash > 0 ? m.riotId.slice(hash) : "";
  return (
    <>
      <span className="riot-name">
        {game}
        {tag && <span className="riot-tag">{tag}</span>}
      </span>
      {m.displayName !== game && m.displayName !== m.riotId && (
        <span className="riot-display">{m.displayName}</span>
      )}
    </>
  );
}
const blank = {
  riotId: "",
  active: true,
  primaryRole: null as Role | null,
  secondaryRole: null as Role | null,
};
export function MembersAdmin() {
  const result = useRemote<AdminMember[]>("/api/admin/members");
  const [editing, setEditing] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const done = (saved?: string) => {
    setEditing(null);
    setNotice(saved ? `${saved} 님의 정보를 저장했습니다.` : "");
    if (saved) result.reload();
  };
  return (
    <section>
      <div className="section-heading">
        <h2>참가자와 포지션</h2>
        <button
          onClick={() => {
            setNotice("");
            setEditing("new");
          }}
        >
          참가자 추가
        </button>
      </div>
      <p className="caption">
        Riot ID로 참가자를 추가하고 게임 계정 정보를 자동으로 연결합니다. 현재
        포지션을 바꾸어도 과거 경기의 확정 역할은 유지됩니다.
      </p>
      <MemberCardLegend />
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {editing === "new" && (
        <div className="panel">
          <MemberEditor done={done} />
        </div>
      )}
      {result.loading ? (
        <Loading />
      ) : result.error ? (
        <ErrorBox error={result.error} retry={result.reload} />
      ) : !result.data?.length ? (
        <Empty />
      ) : (
        <div className="admin-members">
          {result.data.map((m) => (
            <MemberCard
              key={m.id}
              level={3}
              member={withHistoryRoles(m)}
              className={
                "member-panel" + (editing === m.id ? " is-editing" : "")
              }
              name={<AdminName member={m} />}
              rank={{
                tier: m.rankTier,
                division: m.rankDivision,
                unranked: !m.rankTier && m.rankStatus === "unranked",
                stale: !!m.rankTier && m.rankStatus !== "ranked",
              }}
              note={accountNote(m)}
              action={
                <button
                  className="secondary"
                  onClick={() => {
                    setNotice("");
                    setEditing(editing === m.id ? null : m.id);
                  }}
                >
                  {editing === m.id ? "닫기" : "편집"}
                </button>
              }
            >
              {editing === m.id && <MemberEditor member={m} done={done} />}
            </MemberCard>
          ))}
        </div>
      )}
    </section>
  );
}
function MemberEditor({
  member,
  done,
}: {
  member?: AdminMember;
  /** Called with the saved name, or with nothing when the editor is just closed. */
  done: (saved?: string) => void;
}) {
  const [form, setForm] = useState(member ? { ...member } : { ...blank });
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const change = (k: string, v: unknown) => setForm({ ...form, [k]: v });
  const prefer = (k: "primaryRole" | "secondaryRole", role: Role | null) =>
    setForm({ ...form, [k]: role });
  const sameRoles =
    !!form.primaryRole && form.primaryRole === form.secondaryRole;
  // An empty choice follows the match history once the member has three games.
  const automatic = (k: "primaryRole" | "secondaryRole") => {
    const played =
      k === "primaryRole"
        ? member?.historyPrimaryRole
        : member?.historySecondaryRole;
    return played ? `기록 기준 자동 (${roleName[played]})` : "미지정";
  };
  return (
    <div className="editor">
      <form
        className="form-stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(undefined);
          try {
            const body = {
              riotId: form.riotId,
              active: form.active,
              primaryRole: form.primaryRole,
              secondaryRole: form.secondaryRole,
            };
            const saved = await api<AdminMember>(
              "/api/admin/members" + (member ? "/" + member.id : ""),
              member ? "PATCH" : "POST",
              body,
            );
            done(saved?.displayName || form.riotId);
          } catch (e) {
            setError(e);
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="form-grid">
          <label>
            Riot ID
            <input
              required
              placeholder="게임 이름#태그"
              aria-describedby="riot-id-hint"
              value={form.riotId}
              onChange={(e) => change("riotId", e.target.value)}
            />
          </label>
          {(["primaryRole", "secondaryRole"] as const).map((k) => (
            <label key={k}>
              {k === "primaryRole" ? "주 포지션" : "부 포지션"}
              <select
                value={form[k] || ""}
                onChange={(e) =>
                  prefer(k, (e.target.value || null) as Role | null)
                }
              >
                <option value="">{automatic(k)}</option>
                {roles.map((r) => (
                  <option value={r} key={r}>
                    {roleName[r]}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <small id="riot-id-hint">
          Riot ID는 게임 이름과 태그를 #으로 이어서 입력합니다. 예:
          소환사이름#KR1
        </small>
        <small>
          등록된 경기가 3경기 이상이면, 비워 둔 주·부 포지션은 가장 많이 맡은
          포지션 순서로 자동 지정됩니다. 직접 고른 값이 항상 우선합니다.
        </small>
        {sameRoles && (
          <p className="notice amber" role="status">
            주 포지션과 부 포지션은 서로 달라야 합니다.
          </p>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={form.active}
            onChange={(e) => change("active", e.target.checked)}
          />
          팀 추천 대상
        </label>
        <small>해제해도 과거 경기 기록은 유지됩니다.</small>
        <div className="action-row">
          <button disabled={busy || sameRoles}>
            {busy ? "저장 중…" : "참가자 저장"}
          </button>
          <button type="button" className="secondary" onClick={() => done()}>
            닫기
          </button>
        </div>
      </form>
      {error !== undefined && (
        <ErrorBox
          error={error}
          messages={{
            CONFLICT:
              "이미 등록된 Riot ID입니다. 참가자 목록에서 같은 사람이 있는지 확인해 주세요.",
          }}
        />
      )}
    </div>
  );
}
