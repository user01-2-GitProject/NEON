// Who may use the station's desk. It isn't on the live website yet: there, the
// page and its routes answer "not found". On a test copy, a NEON owner or
// somebody with the test link gets in.
import { cookies, headers } from "next/headers";
import { tokenHash } from "@/lib/api-tokens";
import { sql } from "@/lib/db";
import { stationIsTest } from "@/lib/station";
import { ownerId } from "@/lib/token-owner";

export const DESK_COOKIE = "neon_station_test";
const LIVE = /(^|\.)needlesslyengineeredonlinenetwork\.com(:\d+)?$/i;

export async function deskIsHere(): Promise<boolean> {
  return stationIsTest() && !LIVE.test((await headers()).get("host") ?? "");
}

export async function deskKeyOk(key: string | undefined): Promise<boolean> {
  if (!key || !/^[0-9a-f]{48}$/.test(key)) return false;
  const [row] = (await sql`select 1 as ok from app_settings where key = 'station_test_key' and value = ${await tokenHash(key)}`) as { ok: number }[];
  return Boolean(row);
}

export async function mayUseDesk(): Promise<boolean> {
  if (!(await deskIsHere())) return false;
  return (await deskKeyOk((await cookies()).get(DESK_COOKIE)?.value)) || Boolean(await ownerId());
}
