import classes from "#vgclaw/components/common/HomePage.module.css";
import common from "#vgclaw/styles/EmeraldCommon.module.css";
import { createFileRoute, Link } from "@tanstack/react-router";

export type HomePageProps = Record<string, never>;

export function HomePage(_props: Readonly<HomePageProps>) {
  return (
    <div className={`${common.stage} ${common.stageCentered}`}>
      <div className={`${common.frame} ${classes.homeFrame}`}>
        <div className={classes.titleBanner}>
          <h1 className={classes.wordmark}>VGCLAW</h1>
          <div className={classes.versionLockup}>POKEMON CHAMPIONS TEAM BUILDER</div>
        </div>

        <nav className={classes.menuStage} aria-label="Main menu">
          <Link to="/teams" className={classes.menuRow}>
            <span className={classes.menuCursor} aria-hidden="true">
              ▶
            </span>
            <span className={classes.menuContent}>
              <span className={classes.menuTitle}>TEAMS</span>
              <span className={classes.menuDesc}>
                Build, edit, and organize your six-Pokémon battle rosters.
              </span>
            </span>
          </Link>

          <Link to="/chat" className={classes.menuRow}>
            <span className={classes.menuCursor} aria-hidden="true">
              ▶
            </span>
            <span className={classes.menuContent}>
              <span className={classes.menuTitle}>AI ADVISOR</span>
              <span className={classes.menuDesc}>
                Ask about movesets, type matchups, held items, and strategy.
              </span>
            </span>
          </Link>
        </nav>

        <div className={common.messageStrip}>
          <span>Welcome to VGClaw! Choose an option above to begin.</span>
          <span className={common.continueArrow} aria-hidden="true">
            ▼
          </span>
        </div>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/")({
  component: HomePage,
});
