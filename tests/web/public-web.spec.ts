import { expect, test } from "@playwright/test";
import { state } from "./helpers";
test("confirmedObjectiveRulesDescribePerMinuteMetrics", async ({
  page,
  request,
}) => {
  await expect
    .poll(async () => (await request.get("/api/rankings")).status())
    .toBe(200);
  const ranking = await (await request.get("/api/rankings")).json();
  const rules = await (
    await request.get("/api/scoring-versions/" + ranking.scoringVersion)
  ).json();
  expect(rules.algorithmVersion).toBe("objective-position-v1");
  for (const path of [
    "/rankings",
    "/matches/" + state().keys[0],
    "/members/" + state().members[0].id,
  ]) {
    await page.goto(path);
    await page.locator(".rule-note summary").click();
    await expect(page.locator(".rule-note")).toContainText(
      "탑은 분당 포탑 피해",
    );
    await expect(page.locator(".rule-note")).toContainText(
      "정글·미드·원딜·서포터는 분당 목표물 피해",
    );
    await expect(page.locator(".rule-note")).toContainText(
      "두 피해량을 더하거나 섞지 않습니다",
    );
    await expect(page.locator(".rule-note")).not.toContainText("잠정 기준");
  }
  await page.goto("/rankings");
  await page.locator(".rule-note summary").click();
  await expect(page.locator(".rule-note caption")).toBeVisible();
  await page.locator(".rule-note").screenshot({
    path: "docs/validation/assets/2026-10-28-ux-ease-objective-rules.png",
  });
});
test("tenPlayerComparison and missingAssetFallback", async ({ page }) => {
  await page.route("https://ddragon.leagueoflegends.com/**", (r) =>
    r.fulfill({ status: 404, body: "" }),
  );
  await page.goto("/matches/" + state().keys[0]);
  await expect(page.getByRole("heading", { name: "경기 상세" })).toBeVisible();
  await expect(page.getByTestId("player-row")).toHaveCount(10);
  await expect(page.getByText(/KST/).first()).toBeVisible();
  await expect(page.getByText("999999").first()).toBeVisible();
  await expect(page.getByText("Perfect").first()).toBeVisible();
  // The score sits next to the name, and internal identifiers stay off the page.
  await expect(page.locator(".records thead th").nth(1).first()).toHaveText(
    "활약",
  );
  await expect(page.locator(".meta-bar")).toContainText(/패치 \d+\.\d+$/m);
  await expect(page.getByText(/KR:\d+/)).toHaveCount(0);
  // Every record number carries a bar, and the best value of the match is marked.
  await expect(page.locator(".records .stat-bar")).toHaveCount(60);
  await expect(page.locator(".records .stat-championDamage .top")).toHaveCount(
    1,
  );
  // Opening a score shows each item as a bar with its weight under that player.
  const firstRow = page.getByTestId("player-row").first();
  const toggle = firstRow.getByRole("button", { name: /항목 보기/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  const items = page.getByRole("group", { name: /활약 점수 항목/ });
  await expect(items).toHaveCount(1);
  await expect(items.locator("dt")).toHaveCount(7);
  await expect(items.locator(".track")).toHaveCount(7);
  await expect(items.getByText("사망 보정")).toBeVisible();
  await expect(items.getByText(/가중치 \d+(\.\d+)?%/).first()).toBeVisible();
  await expect(items).toContainText("평균 수준인 50");
  // The weighted items add up to the score shown on the button.
  const shown = Number(await firstRow.locator(".score").innerText());
  const parts = await items.locator("dd small").allInnerTexts();
  const sum = parts.reduce((a, t) => a + Number(t.replace(/[^\d.]/g, "")), 0);
  expect(Math.abs(sum - shown)).toBeLessThan(0.05);
  await page.screenshot({
    path: "docs/validation/assets/2026-12-01-match-detail-charts.png",
    fullPage: true,
  });
  await firstRow.getByRole("button", { name: /항목 접기/ }).click();
  await expect(items).toHaveCount(0);
  await toggle.click();
  await page.screenshot({
    path: "docs/validation/assets/2026-10-28-ux-ease-match-desktop.png",
    fullPage: true,
  });
});
test("aggregateKdaFromTotals and provisionalVisible", async ({
  page,
  request,
}) => {
  const s = state();
  const result = await (
    await request.get("/api/members/" + s.members[1].id + "/stats")
  ).json();
  await page.goto("/members/" + s.members[1].id);
  const stats = result.stats;
  await expect(page.locator(".kda-summary")).toContainText(
    stats.kills + " / " + stats.deaths + " / " + stats.assists,
  );
  await expect(page.locator(".kda-summary")).toContainText(
    ((stats.kills + stats.assists) / stats.deaths).toFixed(2) + " KDA",
  );
  await page.goto("/rankings");
  await expect(page.getByText("평가 중")).toBeVisible();
  await expect(
    page.getByRole("link", { name: s.members[10].displayName, exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "docs/validation/assets/2026-10-28-ux-rankings.png",
    fullPage: true,
  });
  // The member cell is one link with a picture and an arrow, so it reads as clickable.
  const cell = page.locator(".rankings tbody tr").first().locator("a");
  await expect(cell).toHaveClass("player-link");
  await expect(cell.getByTestId("member-avatar")).toBeVisible();
  await expect(cell.locator(".go")).toBeVisible();
  await page.screenshot({
    path: "docs/validation/assets/2026-12-01-web-ux-rankings.png",
    fullPage: true,
  });
  const target = await cell.getAttribute("href");
  expect(target).toMatch(/^\/members\//);
  await cell.locator(".go").click();
  await page.waitForURL("**" + target);
});
test("anonymousTeamChoices and keyboard selection", async ({ page }) => {
  await page.goto("/members");
  await expect(page.getByRole("checkbox")).toHaveCount(11);
  const boxes = page.getByRole("checkbox");
  await boxes.first().focus();
  await page.keyboard.press("Space");
  for (let i = 1; i < 10; i++) await boxes.nth(i).check();
  await page.getByRole("button", { name: "팀 추천 받기" }).click();
  await expect(page.locator(".candidate")).toHaveCount(3);
  await expect(page.locator(".team-seat")).toHaveCount(30);
  await page.screenshot({
    path: "docs/validation/assets/2026-10-28-ux-ease-teams.png",
    fullPage: true,
  });
});
test("paginationAndSameParticipantFilters", async ({ page, request }) => {
  await page.goto("/matches");
  await expect(page.locator(".match-card")).toHaveCount(10);
  const first = await page.locator(".match-link").first().getAttribute("href");
  // Finished matches carry no status badge, and the whole card opens the match.
  await expect(page.locator(".match-card .badge")).toHaveCount(0);
  await expect(page.getByText("상세 ↗")).toHaveCount(0);
  await page
    .locator(".match-card")
    .first()
    .click({ position: { x: 8, y: 8 } });
  await page.waitForURL("**" + first);
  await page.goBack();
  await expect(page.locator(".match-card")).toHaveCount(10);
  await page.getByRole("button", { name: "다음 페이지" }).click();
  await expect(page.locator(".match-card")).toHaveCount(2);
  expect(
    await page.locator(".match-link").first().getAttribute("href"),
  ).not.toEqual(first);
  // The member filter is a name search, not a card that looks like a match.
  const search = page.getByRole("combobox", { name: "참가자", exact: true });
  const wanted = (await (await request.get("/api/members")).json()).find(
    (m: any) => m.id === state().members[10].id,
  );
  await page.getByRole("button", { name: "이전 페이지" }).click();
  await expect(page.locator(".match-card")).toHaveCount(10);
  await search.fill("없는이름");
  await expect(page.getByText("일치하는 참가자가 없습니다")).toBeVisible();
  await search.press("Enter");
  await expect(page.locator(".match-card")).toHaveCount(10);
  await search.fill(wanted.displayName.slice(0, 2));
  await page.getByRole("option", { name: wanted.displayName }).click();
  await expect(page.locator(".match-card")).toHaveCount(1);
  await expect(page.locator(".preview-team a.selected")).toHaveCount(1);
  await expect(page.locator(".preview-team a.selected")).toContainText(
    wanted.displayName,
  );
  await expect(page.getByText("참가 경기만 표시 중")).toBeVisible();
  await page.screenshot({
    path: "docs/validation/assets/2026-12-01-web-ux-matches-selected.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "참가자 조건 해제" }).click();
  await expect(page.locator(".match-card")).toHaveCount(10);
  await expect(search).toBeFocused();
  // Arrow keys and Enter choose a member without the mouse.
  await search.fill(wanted.displayName);
  await page.screenshot({
    path: "docs/validation/assets/2026-12-01-web-ux-matches-search.png",
  });
  await search.press("ArrowDown");
  await search.press("ArrowUp");
  await search.press("Enter");
  await expect(page.locator(".match-card")).toHaveCount(1);
  const selected = await (
    await request.get("/api/matches?memberId=" + state().members[10].id)
  ).json();
  const other = selected.items[0].participants.find(
    (p: any) => p.memberId !== state().members[10].id,
  );
  // The history list filters by member only; the champion search was removed.
  expect(other).toBeTruthy();
  await expect(
    page.getByRole("combobox", { name: "챔피언", exact: true }),
  ).toHaveCount(0);
  const bad = await request.get("/api/no-such-route");
  expect(bad.status()).toBe(404);
  expect(bad.headers()["content-type"]).toContain("application/json");
});
test("mobileReadableTablesAndNavigation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/matches/" + state().keys[0]);
  await expect(page.getByTestId("player-row")).toHaveCount(10);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(
    await page
      .locator(".table-scroll")
      .first()
      .evaluate((e) => e.scrollWidth > e.clientWidth),
  ).toBe(true);
  // The name column stays visible while the wide table is scrolled sideways.
  await page
    .locator(".table-scroll")
    .first()
    .evaluate((e) => (e.scrollLeft = e.scrollWidth));
  await expect(page.locator(".player-name").first()).toBeInViewport();
  // The opened score items keep the phone's width instead of the wide table's.
  await page
    .locator(".table-scroll")
    .first()
    .evaluate((e) => (e.scrollLeft = 0));
  await page.locator(".score-toggle").first().click();
  const panel = page.getByRole("group", { name: /활약 점수 항목/ });
  await panel.locator(".track").last().scrollIntoViewIfNeeded();
  await expect(panel.locator(".track").last()).toBeInViewport({ ratio: 1 });
  await expect(panel.locator("dd small").last()).toBeInViewport({ ratio: 1 });
  expect((await panel.boundingBox())!.width).toBeLessThanOrEqual(390);
  await page.screenshot({
    path: "docs/validation/assets/2026-12-01-match-detail-charts-mobile.png",
  });
  await page.screenshot({
    path: "docs/validation/assets/2026-10-28-ux-ease-mobile.png",
    fullPage: true,
  });
  // The larger member names and the search still fit a phone without sideways scrolling.
  await page.goto("/matches");
  await expect(page.locator(".match-card")).toHaveCount(10);
  await page.getByRole("combobox", { name: "참가자", exact: true }).click();
  await expect(page.getByRole("option").first()).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "docs/validation/assets/2026-12-01-web-ux-matches-mobile.png",
  });
  await expect(
    page.getByRole("link", { name: "팀 추천", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "참가자", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "참가자", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "팀 추천 받기" }),
  ).toBeVisible();
});
