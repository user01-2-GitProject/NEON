import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { currentCaller } from "@/lib/current-user";
import { callerCanManageShow } from "@/lib/show-access";
import { getClone } from "@/lib/voice-clones";

// The cloned voice, if the caller may manage the show it belongs to (its
// creator or an approved owner). Anyone else gets null (the route says 404).
export async function cloneForOwner(req: Request, id: string, voiceId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f-]{36}$/i.test(voiceId)) return null;
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller || !(await callerCanManageShow(sql, id, caller))) return null;
  const clone = await getClone(sql, voiceId.toLowerCase());
  return clone && clone.show_id === id ? clone : null;
}

