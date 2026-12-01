import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { sql } from "@/lib/db";

export async function getAgentShowIds(req: Request | NextRequest): Promise<string[] | null> {
  const token = req.headers.get("authorization")?.match(/^Bearer (npt_[A-Za-z0-9_-]{32,})$/)?.[1];
  if (!token) return null;
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const rows = await sql`
    select show_id from agent_tokens where token_hash = ${tokenHash} and revoked_at is null
  ` as { show_id: string }[];
  return rows.length ? [...new Set(rows.map((row) => row.show_id))] : null;
}
