import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("db/migrations/003_live_station.sql", "utf8");

describe("live station migration", () => {
  it("defines the live station tables and speaker constraint", () => {
    expect(migration).toContain("create table if not exists live_agents");
    expect(migration).toContain("create table if not exists live_sessions");
    expect(migration).toContain("create table if not exists live_turns");
    expect(migration).toContain("speaker_type in ('user', 'agent')");
  });
});
