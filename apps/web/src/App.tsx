import { useRemote } from "./api";
import type { Catalog } from "./types";
import { CatalogContext } from "./components/ChampionItemIcon";
import { MatchList } from "./features/matches/List";
import { MatchDetail } from "./features/matches/Detail";
import { Members, Profile } from "./features/members/Profile";
import { Ranking } from "./features/rankings/Ranking";
import { Admin } from "./features/admin/Admin";
export function App() {
  const path = window.location.pathname;
  const catalog = useRemote<Catalog>("/api/assets");
  let content;
  if (path.startsWith("/admin")) content = <Admin path={path} />;
  else if (path.startsWith("/matches/"))
    content = <MatchDetail matchKey={decodeURIComponent(path.slice(9))} />;
  else if (path.startsWith("/members/"))
    content = <Profile id={decodeURIComponent(path.slice(9))} />;
  // Team recommendation lives on the members page; the old address still opens it.
  else if (path === "/members" || path === "/teams") content = <Members />;
  else if (path === "/rankings") content = <Ranking />;
  else content = <MatchList />;
  return (
    <CatalogContext.Provider value={catalog.data}>
      <a className="skip-link" href="#main">
        본문으로 건너뛰기
      </a>
      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href="/matches">
            <span className="brand-mark">CW</span>
            <span>
              CIVIL WAR<small>우리의 내전 기록</small>
            </span>
          </a>
          <nav aria-label="주 메뉴">
            {[
              ["/matches", "경기 기록"],
              ["/members", "참가자"],
              ["/rankings", "활약 랭킹"],
            ].map(([url, label]) => (
              <a
                key={url}
                href={url}
                aria-current={
                  path.startsWith(url) ||
                  (url === "/members" && path === "/teams")
                    ? "page"
                    : undefined
                }
              >
                {label}
              </a>
            ))}
          </nav>
          {/* A bare "운영자" read like a status label, so the link says what it does. */}
          <a
            className="admin-link"
            href="/admin"
            aria-current={path.startsWith("/admin") ? "page" : undefined}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              width="14"
              height="14"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            >
              <rect x="3" y="7" width="10" height="7" rx="1.5" />
              <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
            </svg>
            {path.startsWith("/admin") ? "운영 관리" : "운영자 로그인"}
          </a>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        {content}
      </main>
      <footer>Civil War</footer>
    </CatalogContext.Provider>
  );
}
