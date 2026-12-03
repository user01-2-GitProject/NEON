import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("db/migrations/003_live_station.sql", "utf8");

describe("live station migration", () => {
  it("defines the live station tables and speaker constraint", () => {
    expect(migration).toContain("create table if not exists live_agents");
    expect(migration).toContain("create table if not exists live_sessions");
    expect(migration).toContain("create table if not exists live_turns");
    expect(migration).toContain("speaker_type in ('user', 'agent')");
  });

  it("adds avatar URLs for fresh and existing databases", () => {
    const files = readdirSync("db/migrations");
    expect(files).toContain("004_live_agent_avatars.sql");
    expect(readFileSync("db/schema.sql", "utf8")).toMatch(/avatar_url\s+text/);
    expect(readFileSync("db/migrations/004_live_agent_avatars.sql", "utf8")).toMatch(
      /add column if not exists avatar_url text/i,
    );
  });
});
