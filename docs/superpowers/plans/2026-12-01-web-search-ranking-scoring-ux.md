# 경기 기록 참가자 검색·랭킹 이름·평가 기준 조정 화면 구현 계획

> **실행 담당자 안내:** superpowers:subagent-driven-development 또는 superpowers:executing-plans로 작업 단위마다 진행하고, 체크박스로 단계를 추적한다.

**Goal:** 경기 기록의 참가자 조건을 이름 검색창으로 바꾸고, 경기 카드와 랭킹에서 참가자 이름이 잘 보이게 하며, 평가 기준을 슬라이더로 조정하고 저장 전에 확인 팝업을 띄운다.

**Architecture:** 화면에서 분리할 수 있는 계산(이름 후보 찾기, 가중치 비교·증감·남은 값 반영)은 순수 함수 파일로 두고 Vitest로 검증한다. 화면은 기존 React 컴포넌트와 `styles.css`를 고치고, 실제 서버를 띄우는 Playwright 웹 시험으로 동작을 확인한다. 서버 코드와 API는 바꾸지 않는다.

**Tech Stack:** React 19 + TypeScript, 일반 CSS(`apps/web/src/styles.css`), Vitest, Playwright.

**Spec:** [경기 기록 참가자 검색·랭킹 이름·평가 기준 조정 화면 결정](../decisions/2026-12-01-web-search-ranking-scoring-ux.md). 현재 제품 기준의 정본은 [제품 명세](../../spec.md)이며, 이 계획은 2026-12-01 당시의 작업 순서를 보존한다. 실행 결과는 [검증 보고서](../../validation/2026-12-01-web-search-ranking-scoring-ux-report.md)에 있다.

## Global Constraints

- 서버 API·요청·응답을 바꾸지 않는다. 새 의존성을 추가하지 않는다.
- 참가자 프로필 안의 경기 목록(`MatchList`의 `memberId` 지정)에는 검색창을 두지 않는다.
- 가중치 조건은 포지션별 합계 100, 음수 없음, 승패 최대 5다. 슬라이더는 0.5 단위, −/+ 버튼은 0.1 단위다.
- 색·모서리·간격은 `styles.css`와 `packages/ui/tokens.css`의 기존 변수를 쓴다.
- 커밋 메시지는 `영어 유형: 한글 제목` 형식이며 공동 작성자 줄을 넣지 않는다. 커밋 전 `pnpm format`을 실행한다.
- 단위 시험은 `pnpm test`, 형식 검사는 `pnpm typecheck`·`pnpm format:check`, 웹 시험은 `docker compose -f infra/compose.test.yml up -d --wait` 뒤 `pnpm build:web`과 서버 JAR 준비 후 `pnpm test:web`으로 실행한다([개발 안내](../../development/setup.md)).

## Review Focus

1. **검색어와 일치하는 참가자가 없음:** ‘일치하는 참가자가 없습니다’를 보여 주고 Enter를 눌러도 조건이 바뀌지 않는다. → Task 1 `noMatchReturnsEmpty`, Task 2 웹 시험
2. **0.1 단위 증감을 여러 번 반복:** 부동소수 오차가 쌓여 합계 100 판정이 틀어지면 안 된다. → Task 1 `repeatedStepsStayOnOneDecimal`
3. **남은 값 반영이 범위를 넘김(승패 5 초과, 0 미만):** 범위 한도까지만 반영하고 나머지는 부족·초과로 계속 표시한다. → Task 1 `fillRemainderClampsToRange`
4. **가중치는 그대로 두고 버전 이름만 바꿔 저장:** 팝업과 서버 요청 없이 동일 안내만 보여 준다. → Task 4 웹 시험
5. **확인 팝업에서 저장이 실패(같은 이름의 버전):** 팝업을 닫고 오류를 보여 주며 조정하던 값은 남는다. → Task 4 웹 시험

---

### Task 1: 화면에서 쓰는 계산 함수

**Files:**
- Create: `apps/web/src/features/matches/member-search.ts`, `apps/web/src/features/matches/member-search.test.ts`
- Create: `apps/web/src/features/admin/weights.ts`, `apps/web/src/features/admin/weights.test.ts`

**Interfaces (Produces):**
- `matchMembers<T extends { displayName: string }>(members: T[], query: string): T[]` — 공백과 대소문자를 무시하고 이름에 검색어가 들어간 참가자를 돌려준다. 이름이 검색어로 시작하는 참가자가 먼저 오고, 그 안에서는 원래 순서를 지킨다. 빈 검색어는 전체를 돌려준다.
- `type Weights = Record<string, number>`
- `maxWeight(metric: string): number` — `win`은 5, 나머지는 100.
- `total(weights: Weights): number`, `isHundred(total: number): boolean` — `Scoring.tsx`의 기존 `sum`·`isHundred`를 옮긴다.
- `stepWeight(value: number, delta: number, metric: string): number` — 더한 값을 소수 한 자리로 반올림하고 0~`maxWeight`로 제한한다.
- `fillRemainder(weights: Weights, metric: string): Weights` — `100 − 합계`를 그 항목에 더하되 `stepWeight`와 같은 범위·반올림을 적용한 새 객체를 돌려준다.
- `weightChanges(previous: Record<string, Weights>, draft: Record<string, Weights>): { role: string; metric: string; from: number; to: number }[]` — 포지션·항목 순서(`roles`, `metricName`의 키 순서)로 값이 다른 항목만 돌려준다. 0.05 미만의 차이는 같은 값으로 본다.

- [x] **Step 1: 실패하는 시험 작성.** `member-search.test.ts`에 `prefixMatchesComeFirst`(‘여’ → 여울·여름이 하여름보다 앞), `ignoresCaseAndSpaces`(‘ab c’가 ‘AbC#TEST’와 일치), `noMatchReturnsEmpty`, `emptyQueryReturnsAll`. `weights.test.ts`에 `repeatedStepsStayOnOneDecimal`(0에서 +0.1을 30번 → 정확히 3), `stepClampsToRange`(`win` 4.9 +0.5 → 5, 0 −0.1 → 0), `fillRemainderAddsShortage`(합계 97에서 damage +3), `fillRemainderClampsToRange`(합계 90에서 `win` 3 → 5, 합계 110에서 값 4인 항목 → 0), `weightChangesListsOnlyDifferences`(한 항목 30 → 35만 반환), `identicalRulesHaveNoChanges`.
- [x] **Step 2: `pnpm test`로 실패 확인.**
- [x] **Step 3: 두 파일 구현.**
- [x] **Step 4: `pnpm test` 통과 확인.**
- [x] **Step 5: 커밋** `feat: 참가자 이름 검색과 가중치 계산 함수 추가`

### Task 2: 경기 기록의 참가자 검색창과 참가자 이름 표시

**Files:**
- Create: `apps/web/src/features/matches/MemberSearch.tsx`
- Modify: `apps/web/src/features/matches/List.tsx`, `apps/web/src/styles.css`
- Test: `tests/web/public-web.spec.ts`, `tests/web/light-ui.spec.ts`

**Interfaces:**
- Consumes: `matchMembers` (Task 1), `MemberAvatar`.
- Produces: `MemberSearch({ members, value, onChange }: { members: PublicMember[]; value: string; onChange: (memberId: string) => void })`.

동작 기준:
- 입력란은 `role="combobox"`, 접근 이름 ‘참가자’, 안내 글 ‘참가자 이름으로 검색’이다. 후보 목록은 `role="listbox"`, 후보는 `role="option"`이며 프로필 사진과 이름을 보여 준다.
- 입력하거나 초점을 받으면 목록이 열린다. 아래·위 방향키로 후보를 옮기고 Enter로 고르며 Esc나 바깥 누르기로 닫는다. 후보가 없으면 ‘일치하는 참가자가 없습니다’를 보여 준다.
- 참가자를 고르면 입력란 자리에 사진·이름과 ‘참가자 조건 해제’ 버튼(×)이 있는 표시가 나오고, 옆에 ‘참가 경기만 표시 중’을 보여 준다. 해제하면 입력란으로 돌아가 초점을 받는다.
- 참가자 목록을 불러오지 못하면 입력란을 비활성화하고 경기 목록은 그대로 보여 준다.
- `.filters` 흰 상자 대신 배경·테두리가 없는 `.match-toolbar`를 쓴다. `.filters` 규칙은 다른 곳에서 쓰지 않으면 지운다.
- `.preview-team small`(참가자 이름)은 12px, 굵기 600, `var(--text)` 색으로 바꾸고 칸 너비를 그에 맞게 넓힌다. 390px 너비에서 가로 넘침이 없어야 한다.
- 조건으로 고른 참가자의 칸에는 `selected` 클래스를 붙여 초상화 테두리와 이름을 `var(--cyan)`으로 강조한다.

- [x] **Step 1: 웹 시험 수정.** `public-web.spec.ts`의 `selectOption` 부분을 ‘입력란에 이름 앞 두 글자 입력 → 그 참가자 이름의 `option` 누르기 → `.match-card` 1개 → `.preview-team a.selected` 1개 → ‘참가자 조건 해제’ 누르기 → `.match-card` 10개’로 바꾼다. 같은 시험에 ‘없는이름’ 입력 시 ‘일치하는 참가자가 없습니다’ 표시와 Enter 뒤 카드 수 유지, 방향키+Enter로 고르기를 더한다. `light-ui.spec.ts`의 참가자 `combobox` 확인은 그대로 통과해야 하며, `.filters`가 없음을 확인하는 줄을 더한다.
- [x] **Step 2: `MemberSearch.tsx` 구현과 `List.tsx` 교체.**
- [x] **Step 3: CSS 수정.**
- [x] **Step 4: `pnpm typecheck && pnpm format && pnpm build:web` 통과 확인.**
- [x] **Step 5: 커밋** `feat: 경기 기록 참가자 검색창과 참가자 이름 강조`

### Task 3: 활약 랭킹의 참가자 칸

**Files:**
- Modify: `apps/web/src/features/rankings/Ranking.tsx`, `apps/web/src/styles.css`
- Test: `tests/web/public-web.spec.ts`

동작 기준:
- 참가자 칸은 `a.player-link` 하나이며 안에 `MemberAvatar`(작은 크기), 이름(`.player-name`), 화살표 `›`(`aria-hidden`)를 둔다. 프로필 사진 번호는 `/api/members`를 함께 읽어 `memberId`로 찾고, 못 찾으면 이름 첫 글자를 보여 준다.
- 링크는 칸 전체를 채운다. 행에 마우스를 올리거나 링크가 초점을 받으면 행 배경이 `var(--surface-alt)` 계열로 바뀌고 이름에 밑줄, 화살표에 `var(--cyan)` 색이 적용된다. 화살표는 평소에도 보인다.
- 경기 상세 표처럼 `.player-name`을 쓰는 다른 화면의 모양은 바꾸지 않는다(새 규칙은 `.rankings` 아래로 한정).

- [x] **Step 1: 웹 시험 추가.** `/rankings`에서 첫 행의 `a.player-link`가 `/members/` 주소를 가지고 `member-avatar`를 포함하며, 누르면 프로필 화면으로 이동하는지 확인한다.
- [x] **Step 2: 구현과 CSS.**
- [x] **Step 3: `pnpm typecheck && pnpm format && pnpm build:web` 통과 확인.**
- [x] **Step 4: 커밋** `feat: 랭킹 참가자 이름을 사진과 화살표가 있는 링크로 표시`

### Task 4: 평가 기준 슬라이더와 저장 확인 팝업

**Files:**
- Create: `apps/web/src/features/admin/WeightEditor.tsx`
- Modify: `apps/web/src/features/admin/Scoring.tsx`, `apps/web/src/styles.css`
- Test: `tests/web/admin-web.spec.ts`

**Interfaces:**
- Consumes: Task 1의 `weights.ts` 전부.
- Produces: `WeightEditor({ role, weights, onChange }: { role: Role; weights: Weights; onChange: (next: Weights) => void })` — 포지션 한 개의 카드.

동작 기준:
- 포지션마다 카드 한 개: 포지션 이름, 합계(‘합계 97.0 · 3.0 부족’ / ‘… 초과’, 100이면 ‘합계 100’), 항목 비중을 항목별 색으로 나눈 구성 막대(`aria-hidden`, 합계가 100 미만이면 빈 구간, 초과면 경고색 테두리), 항목 7행.
- 항목 행: 색 점 + 항목 이름(승패는 ‘승패 (최대 5)’), ‘−’ 버튼, `input type="range"`(접근 이름은 기존과 같은 ‘탑 피해량 가중치’, `step` 0.5, 최대 `maxWeight`), ‘+’ 버튼, 소수 한 자리 값. −/+ 버튼의 접근 이름은 ‘탑 피해량 0.1 줄이기’·‘탑 피해량 0.1 늘리기’다.
- 합계가 100이 아니면 각 행에 ‘남은 값 반영’ 버튼(접근 이름 ‘탑 성장에 남은 값 반영’)을 보여 준다.
- 숫자 입력란과 기존 `table.weights` 편집 표는 없앤다. 버전 기록의 `WeightsTable`은 그대로 둔다.
- 저장 버튼은 합계·범위 문제가 있으면 기존처럼 비활성화한다. 누르면:
  - `weightChanges(최신 버전, 초안)`이 비어 있으면 `role="status"`로 ‘최신 평가 기준과 동일합니다. 변경한 항목이 없어 저장하지 않았습니다.’를 보여 주고 끝낸다.
  - 아니면 `<dialog>`를 `showModal()`로 연다. 제목 ‘평가 기준을 바꾸고 전체 기록을 다시 계산할까요?’, 본문 ‘지금까지 등록된 모든 경기의 점수와 랭킹을 새 기준으로 다시 계산합니다. 저장한 버전은 고칠 수 없습니다.’, 새 버전 이름, 바뀐 항목 목록(‘탑 피해량 20 → 21’), 버튼 ‘돌아가기’와 ‘재계산 시작’.
  - ‘재계산 시작’은 기존 저장 요청을 보낸다. 성공하면 팝업을 닫고 기존 안내를 보여 주며, 실패하면 팝업을 닫고 기존 `ErrorBox`를 보여 준다. 초안은 유지한다.
- 화면 안내 문구의 ‘저장하면 … 다시 계산합니다’ 뒤에 확인 절차가 있음을 한 문장으로 알린다.

- [x] **Step 1: 웹 시험 수정.** `weightsCreateNewVersion…`에서 ① 아무것도 바꾸지 않고(버전 이름만 `browser-v2`로 바꾼 상태) 저장을 눌러 동일 안내가 보이고 `dialog`가 없으며 버전 수가 그대로임을 확인, ② ‘탑 피해량 0.1 늘리기’를 10번 눌러 합계 경고와 버튼 비활성 확인(기존 화면 캡처 경로 유지), ③ ‘탑 성장에 남은 값 반영’으로 합계 복구, ④ 저장 → `dialog`에 ‘탑 피해량’과 ‘탑 성장’ 변경이 보임 → ‘돌아가기’ 뒤 버전 수 그대로 → 다시 저장 → ‘재계산 시작’ → 기존 성공 안내와 이후 검증은 그대로. ⑤ 시험 끝에 같은 이름 `browser-v2`로 값을 하나 바꿔 다시 저장해 팝업이 닫히고 ‘같은 이름의 버전이 이미 있습니다’가 보이는지 확인한다.
- [x] **Step 2: `WeightEditor.tsx` 구현, `Scoring.tsx` 교체, CSS.**
- [x] **Step 3: `pnpm typecheck && pnpm format && pnpm test && pnpm build:web` 통과 확인.**
- [x] **Step 4: 커밋** `feat: 평가 기준 슬라이더 조정과 재계산 확인 팝업 추가`

### Task 5: 전체 검증과 문서 반영

**Files:**
- Modify: `docs/spec.md`(웹 경기 목록 문단, 운영자 확인 문단, 평가 규칙 문단에 현재 기준 한두 문장), `docs/status.md`, `docs/ssot.json`, `docs/README.md`(생성)
- Create: `docs/validation/2026-12-01-web-search-ranking-scoring-ux-report.md`, `docs/validation/assets/2026-12-01-web-ux-*.png`

- [x] **Step 1: `pnpm test:web` 전체 실행.** 실패는 원인을 고친 뒤 다시 실행한다.
- [x] **Step 2: 화면 확인과 캡처.** 넓은 화면과 390px에서 경기 기록(검색 전·후보 열림·선택 후), 랭킹, 평가 기준(조정 중·확인 팝업)을 캡처해 `docs/validation/assets/`에 둔다.
- [x] **Step 3: 명세·진행 상태 갱신과 검증 보고서 작성.** 보고서에는 환경, 실행한 명령과 결과, 시험 수가 무엇을 센 값인지, 확인하지 못한 항목을 적는다.
- [x] **Step 4: 결정 기록·이 계획·보고서를 정본 목록에 등록하고 `pnpm docs:index && pnpm test:docs && pnpm docs:check` 통과 확인.**
- [x] **Step 5: 커밋** `docs: 참가자 검색·랭킹 이름·평가 기준 조정 화면의 결정·명세·검증 기록`
