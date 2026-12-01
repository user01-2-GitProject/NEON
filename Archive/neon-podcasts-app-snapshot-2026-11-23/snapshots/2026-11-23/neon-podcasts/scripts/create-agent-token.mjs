import { randomBytes, createHash } from "node:crypto";
import { neon } from "@neondatabase/serverless";

const showId = process.argv[2];
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(showId ?? "")) {
  throw new Error("Usage: node scripts/create-agent-token.mjs <show-uuid>");
}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");

const token = `npt_${randomBytes(32).toString("base64url")}`;
const tokenHash = createHash("sha256").update(token).digest("hex");
const sql = neon(process.env.DATABASE_URL);
await sql`insert into agent_tokens (show_id, token_hash) values (${showId}, ${tokenHash})`;
process.stdout.write(`${token}\n`);
