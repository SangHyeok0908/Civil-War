import { expect, test } from "@playwright/test";
import { login, sql } from "./helpers";

test.beforeAll(() => {
  sql(
    "INSERT INTO member_profile_snapshots(member_id,riot_id,profile_icon_id,observed_at,next_attempt_at) SELECT id,riot_id,29,now(),now()+interval '1 day' FROM members ON CONFLICT(member_id) DO UPDATE SET riot_id=excluded.riot_id,profile_icon_id=29",
  );
});

test("history keeps only the member filter and a quiet footer", async ({
  page,
}) => {
  await page.goto("/matches");
  await expect(
    page.getByRole("combobox", { name: "참가자", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".filters")).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "챔피언", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText("그 챔피언으로 플레이한")).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "포지션", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "승패", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator("footer")).toHaveText("Civil War");
  await expect(
    page.locator(".match-card .asset.champion").first(),
  ).toBeVisible();
  await expect(page.locator(".match-card .member-avatar")).toHaveCount(0);
});

test("cached Riot portraits appear in members admin and team results", async ({
  page,
  request,
}) => {
  await page.route("**/img/profileicon/*.png", (route) =>
    route.fulfill({
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1b8AAAAASUVORK5CYII=",
        "base64",
      ),
    }),
  );
  // The previous spec cancels a match; recommending before that recalculation ends returns 202.
  await expect
    .poll(async () => (await request.get("/api/rankings")).status())
    .toBe(200);
  const members = await (await request.get("/api/members")).json();
  expect(members[0].profileIconId).toBe(29);
  expect(JSON.stringify(members)).not.toMatch(/puuid|riotId|token/);
  await page.goto("/members");
  await expect(page.locator(".member-avatar img")).toHaveCount(members.length);
  await expect(page.locator(".member-avatar img").first()).toHaveAttribute(
    "src",
    /\/profileicon\/29\.png$/,
  );
  await expect(page.locator(".member-pick input")).toHaveCount(
    members.filter((m: any) => m.active).length,
  );
  for (let i = 0; i < 10; i++) await page.getByRole("checkbox").nth(i).check();
  await page.getByRole("button", { name: "팀 추천 받기" }).click();
  await expect(page.locator(".team-seat .member-avatar img")).toHaveCount(30);
  await login(page, request);
  await expect(page.locator(".admin-members .member-avatar img")).toHaveCount(
    members.length,
  );
});

test("portrait host failure falls back without blocking selection", async ({
  page,
}) => {
  await page.route("**/img/profileicon/*.png", (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await page.goto("/members");
  await expect(page.locator(".member-avatar").first()).toContainText(/\S/);
  await expect(page.locator(".member-avatar img").first()).toHaveCount(0);
  await page.getByRole("checkbox").first().check();
  await expect(page.getByRole("checkbox").first()).toBeChecked();
});

test("page navigation returns to the new records and restores a clear focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/matches");
  await page.getByRole("button", { name: "다음 페이지", exact: true }).click();
  await expect(page.locator('.pagination [aria-current="page"]')).toHaveText(
    "2 페이지",
  );
  await expect(page.locator(".match-link").first()).toBeInViewport();
  await expect(
    page.getByRole("region", { name: "경기 기록", exact: true }),
  ).toBeFocused();
});

test("public member list marks only members excluded from team selection", async ({
  page,
}) => {
  await page.goto("/members");
  await expect(page.locator(".member-card").first()).toBeVisible();
  await expect(page.locator(".member-card-action > .badge")).toHaveCount(0);
  await page.route("**/api/members", async (route) => {
    const response = await route.fetch();
    const members = await response.json();
    members[0].active = false;
    await route.fulfill({ response, json: members });
  });
  await page.reload();
  await expect(page.locator(".member-card-action > .badge")).toHaveCount(1);
  await expect(
    page
      .locator(".member-card")
      .first()
      .locator(".member-card-action > .badge"),
  ).toHaveText("팀 추천 제외");
  // An excluded member cannot be picked for a team.
  await expect(
    page.locator(".member-card").first().getByRole("checkbox"),
  ).toHaveCount(0);
});

test("long Riot IDs remain readable beside admin controls on a small screen", async ({
  page,
  request,
}) => {
  await login(page, request);
  await page.route("**/api/admin/members", async (route) => {
    const response = await route.fetch();
    const members = await response.json();
    members[0].displayName = "VeryLongGameName#KR123";
    members[0].riotId = "VeryLongGameName#KR123";
    await route.fulfill({ response, json: members });
  });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.reload();
  const identity = page.locator(".admin-members .member-name").first();
  await expect(identity).toHaveText("VeryLongGameName#KR123");
  expect(
    await identity.evaluate(
      (element) => element.scrollWidth <= element.clientWidth,
    ),
  ).toBe(true);
  await page
    .locator(".admin-members .member-card")
    .first()
    .getByRole("button", { name: "편집", exact: true })
    .click();
  await expect(
    page.getByRole("textbox", { name: "Riot ID", exact: true }),
  ).toBeVisible();
});

test("members and admin share one member card with a tint for history positions and a rank crest", async ({
  page,
  request,
}) => {
  await page.route("**/api/members", async (route) => {
    const response = await route.fetch();
    const members = await response.json();
    Object.assign(members[0], {
      rolesFromHistory: true,
      rankTier: "GOLD",
      rankDivision: "II",
    });
    Object.assign(members[1], { unranked: true });
    await route.fulfill({ response, json: members });
  });
  await page.goto("/members");
  const cards = page.locator(".member-card");
  await expect(cards.first()).toBeVisible();
  // The old "가능" line and the "기록 기준" badge are gone; the tint says it.
  await expect(cards.filter({ hasText: /가능/ })).toHaveCount(0);
  await expect(
    page.locator(".member-card .badge", { hasText: "기록 기준" }),
  ).toHaveCount(0);
  await expect(page.locator(".member-card.from-history")).toHaveCount(1);
  await expect(cards.first()).toHaveClass(/from-history/);
  await expect(cards.first().locator("dt")).toHaveText([
    "주 포지션",
    "부 포지션",
  ]);
  await expect(page.locator(".member-legend")).toContainText("파란 배경");
  await expect(page.locator(".lead-list li")).toHaveCount(2);
  const gold = cards.first().getByTestId("rank-icon");
  await expect(gold).toHaveAttribute("alt", "골드 II");
  await expect(gold).toHaveAttribute("src", "/rank/gold.svg");
  // The crest is served from this site, so the image policy lets it load.
  await expect
    .poll(() => gold.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  // The card-wide profile link must not cover the crest, or its tooltip never shows.
  expect(
    await gold.evaluate((img) => {
      const r = img.getBoundingClientRect();
      return (
        document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === img
      );
    }),
  ).toBe(true);
  await expect(cards.nth(1).getByTestId("rank-icon")).toHaveAttribute(
    "alt",
    "솔로랭크 등급 없음",
  );
  // Before the first lookup nothing is shown.
  await expect(cards.nth(2).getByTestId("rank-icon")).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({
    path: "docs/validation/assets/2026-12-01-member-card-members.png",
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({
    path: "docs/validation/assets/2026-12-01-member-card-members-mobile.png",
  });
  await page.setViewportSize({ width: 1280, height: 900 });

  await page.unroute("**/api/members");
  await expect
    .poll(async () => (await request.get("/api/rankings")).status())
    .toBe(200);
  await page.reload();
  for (let i = 0; i < 10; i++) await page.getByRole("checkbox").nth(i).check();
  await expect(page.locator(".member-card.selected")).toHaveCount(10);
  await page.getByRole("button", { name: "팀 추천 받기" }).click();
  const fits = page.locator(".candidate").first().locator(".seat-fit");
  await expect(fits).toHaveCount(10);
  await page.locator(".candidate").first().screenshot({
    path: "docs/validation/assets/2026-12-01-member-card-team-result.png",
  });
  for (const fit of await fits.allTextContents())
    expect(fit).toMatch(/^(주|부|그 외)$/);
  await expect(fits.filter({ hasText: "주" }).first()).toBeVisible();

  await login(page, request);
  await page.route("**/api/admin/members", async (route) => {
    const response = await route.fetch();
    const members = await response.json();
    Object.assign(members[0], {
      rankStatus: "unranked",
      rankTier: null,
      primaryRole: null,
      secondaryRole: null,
      historyPrimaryRole: "BOTTOM",
      historySecondaryRole: null,
    });
    await route.fulfill({ response, json: members });
  });
  await page.reload();
  const admin = page.locator(".admin-members .member-card").first();
  const riotId = (await admin.locator(".member-name").textContent()) ?? "";
  // The Riot ID shows once, its tag dimmed, and no second copy of the name.
  expect(riotId).toMatch(/^[^#]+#[^#]+$/);
  await expect(admin.locator(".riot-tag")).toHaveText(/^#/);
  await expect(admin.locator(".riot-display")).toHaveCount(0);
  await expect(admin).toHaveClass(/from-history/);
  await expect(admin.locator("dd").first()).toHaveText("원딜");
  await expect(admin.getByTestId("rank-icon")).toHaveAttribute(
    "alt",
    "솔로랭크 등급 없음",
  );
  await expect(admin).not.toContainText("솔로랭크 등급 없음");
  await page.screenshot({
    path: "docs/validation/assets/2026-12-01-member-card-admin.png",
  });
  await admin.getByRole("button", { name: "편집", exact: true }).click();
  await expect(page.getByText("가능한 포지션")).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "주 포지션", exact: true }),
  ).toBeVisible();
});
