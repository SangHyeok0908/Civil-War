# 참가자 카드 통일·맡을 수 있는 포지션 제거 구현 계획

> **실행 담당자 안내:** superpowers:executing-plans로 작업 단위마다 진행하고, 체크박스로 단계를 추적한다.

기록일: 2026-12-01. 사용자가 설계를 승인하고 진행을 지시해 같은 세션에서 구현 담당자가 직접 실행한다.

**Goal:** 맡을 수 있는 포지션을 없애고 팀 추천을 B-3 규칙으로 바꾼 뒤, members와 admin이 같은 참가자 카드(배경색으로 기록 기준 구분, 티어 아이콘)를 쓰게 한다.

**Architecture:** 서버는 `Member` 계약에서 `allowedRoles`를 지우고 `TeamRecommender`가 모든 포지션을 조사해 두 단계(전체 최소 차이 → 허용 범위 안 선호 비용 순)로 후보를 고른다. 공개 참가자 응답에 등급 세 필드를 더한다. 웹은 `MemberCard`·`RankIcon` 공통 컴포넌트를 만들고 두 화면이 오른쪽 동작 영역만 다르게 채운다.

**Tech Stack:** Spring Boot(Java 21), JUnit·AssertJ, React 19·TypeScript, Playwright, Vitest.

**Spec:** [결정 기록](../decisions/2026-12-01-member-card-positions.md). 현재 제품 기준의 정본은 [제품 명세](../../spec.md)이며, 이 계획은 2026-12-01 당시의 작업 순서를 보존한다. 실행 결과와 계획과 달라진 점(Task 1·2를 한 커밋으로 합침, 거절 코드 422)은 [검증 보고서](../../validation/2026-12-01-member-card-positions-report.md)와 [결정 기록](../decisions/2026-12-01-member-card-positions.md#구현-담당자가-정한-세부-사항)에 있다.

## Global Constraints

- 허용값은 기존 `teamTolerance` 5를 그대로 쓴다. 후보는 최대 3개, 서로 다른 선수 구성만 제공한다.
- 선호 비용: 주 0, 부 1, 그 밖 2. 주·부가 모두 비면 어느 포지션이든 2.
- 데이터베이스 `allowed_roles` 열은 남긴다. 새 참가자는 빈 문자열로 저장하고 읽지 않는다.
- 공개 응답에 추가하는 필드는 `rankTier`(string|null), `rankDivision`(string|null), `unranked`(boolean)뿐이다.
- 티어 아이콘은 `apps/web/public/rank/<tier 소문자>.svg`와 `unranked.svg`로 자체 제공하고 CSP는 바꾸지 않는다.
- 화면 문구: 항목 이름 `주 포지션`·`부 포지션`, 빈 값 `미지정`, 결과 자리 표시 `주`·`부`·`그 외`.
- 커밋 메시지는 `영어 유형: 한글 제목` 형식이다.

## Review Focus

- 주·부 포지션이 모두 빈 10명: 추천이 실패하지 않고 후보를 낸다 → Task 1 `noPositionsStillRecommends`.
- 최소 차이 조합은 낯선 포지션을 쓰지만 5점 안에 주 포지션만 쓰는 조합이 있음: 후자가 첫 후보 → Task 1 `preferenceWithinTolerance`.
- 주 포지션 조합이 5점을 넘게 불균형: 균형 조합이 첫 후보 → Task 1 `balanceBeyondTolerance`.
- 요청에 `allowedRoles`가 남아 있음: 422 거절 → Task 2 HTTP 시험.
- 등급 조회 전·실패 참가자: 아이콘 없음, 화면이 깨지지 않음 → Task 3 웹 시험.

---

### Task 1: 팀 추천 B-3 규칙과 allowedRoles 제거(도메인)

**Files:**
- Modify: `apps/server/src/main/java/cw/contracts/MemberContracts.java`, `apps/server/src/main/java/cw/domain/TeamRecommender.java`
- Test: `apps/server/src/test/java/cw/domain/TeamRecommenderTest.java`, `ScoringServiceTest.java`, `RoleSkillCalculatorTest.java`

**Interfaces:**
- Produces: `Member` 레코드에서 `allowedRoles` 구성 요소 삭제(10인자 축약 생성자는 9인자). `withHistoryRoles()`는 운영자 값이 빈 항목만 기록으로 채운다. `TeamRecommender.recommend(...)` 시그니처는 그대로.

- [ ] 시험 작성: `noPositionsStillRecommends`(주·부 null 10명 → 후보 1–3개, reason null), `preferenceWithinTolerance`(m0의 TOP 실력을 바꿔 최소 차이 조합이 m0을 다른 포지션에 두게 하고, 주 포지션만 쓰는 조합이 5점 안에 있으면 첫 후보의 모든 자리가 주 포지션), `balanceBeyondTolerance`(주 포지션 조합 차이가 5점 초과면 첫 후보 차이가 전체 최소), 기존 `allTenAllFiveRolesBenchmark126Partitions` 2000ms 유지. `allowedRolesOnly…`·`impossibleMatching`·`balanceBeforePreference` 삭제.
- [ ] 실패 확인: `./apps/server/gradlew -p apps/server test --tests cw.domain.TeamRecommenderTest`
- [ ] 구현: 모든 멤버가 모든 포지션 후보. `findRoleShortage` 삭제. 1차로 126개 구성의 전체 최소 차이 `d`, 2차로 구성마다 `차이 ≤ d + tolerance`인 배정 쌍 중 (선호 비용, 차이, 서명) 최소 하나를 골라 같은 순서로 정렬해 3개 제공.
- [ ] 통과 확인 후 커밋 `feat: 팀 추천이 모든 포지션을 조사하고 허용 범위 안에서 포지션을 우선`

### Task 2: 참가자 API에서 allowedRoles 제거·공개 등급 추가

**Files:**
- Modify: `apps/server/src/main/java/cw/members/MemberService.java`, `MemberContracts.java`(PublicMember), `scripts/web-test-server.mjs`, `docs/contracts/stage1.schema.json`, `stage3.schema.json`
- Test: `apps/server/src/test/java/cw/members/RoleHistoryIntegrationTest.java`, `cw/auth/HttpBoundaryIntegrationTest.java`, `cw/support/DatabaseTestSupport.java`

**Interfaces:**
- Produces: `PublicMember(id, displayName, active, primaryRole, secondaryRole, profileIconId, rolesFromHistory, rankTier, rankDivision, unranked)`. `unranked = rankTier == null && "unranked".equals(rankStatus)`.

- [ ] 시험 작성: 공개 응답에 `allowedRoles`가 없고 등급 세 필드가 있음, `allowedRoles`를 담은 PATCH는 422(계획 작성 때 400으로 잘못 적었던 값), 기록 기준 채우기는 운영자 값 우선.
- [ ] 구현: 입력 허용 필드에서 `allowedRoles` 제거, 주·부 ⊂ 가능 검증 삭제, 재계산 판단에서 제외.
- [ ] `./apps/server/gradlew -p apps/server build` 통과 후 커밋 `feat: 참가자 API에서 맡을 수 있는 포지션을 없애고 공개 등급 추가`

### Task 3: 공통 참가자 카드·티어 아이콘(웹)

**Files:**
- Create: `apps/web/src/components/MemberCard.tsx`, `apps/web/src/components/RankIcon.tsx`, `apps/web/public/rank/*.svg`(11개)
- Modify: `apps/web/src/types.ts`, `features/teams/Recommendation.tsx`, `features/admin/Members.tsx`, `styles.css`
- Test: `tests/web/light-ui.spec.ts`, 필요하면 새 `tests/web/member-card.spec.ts`

**Interfaces:**
- `RankIcon({ tier, division, unranked })`: tier가 있으면 해당 SVG와 `골드 II` 대체 글·툴팁, unranked면 `등급 없음`, 둘 다 없으면 `null`.
- `MemberCard({ member, title, warning?, action, children? })`: 아바타·제목·티어·주/부 포지션 줄, `rolesFromHistory`면 `from-history` 클래스와 낭독용 문구 `기록 기준 포지션`.

- [ ] 웹 시험 작성: members 카드에 `가능` 글자 없음, 기록 기준 카드 배경 클래스, admin 카드 제목이 Riot ID 한 번만, 등급 없음 아이콘, 결과 자리 `주`/`부`/`그 외`.
- [ ] 구현과 안내 문구 두 줄·범례, admin 편집 양식의 가능한 포지션 제거.
- [ ] `pnpm typecheck && pnpm test && pnpm format:check && pnpm test:web` 통과, 넓은·좁은 화면 캡처를 `docs/validation/assets/`에 저장 후 커밋 `feat: 참가자 화면과 운영 화면이 같은 참가자 카드와 티어 아이콘 사용`

### Task 4: 문서 갱신

- [ ] `docs/spec.md` R03·후보 선택 규칙, `docs/contracts/api.md`, `docs/status.md`, `docs/runbooks/home-server.md`를 현재 기준으로 고치고 검증 보고서 `docs/validation/2026-12-01-member-card-positions-report.md`를 작성해 정본 목록에 등록.
- [ ] `pnpm docs:index && pnpm test:docs && pnpm docs:check` 통과 후 커밋 `docs: 참가자 카드·포지션 제거 결정과 검증 기록`
