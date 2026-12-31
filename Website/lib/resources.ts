// What the work in hand may spend. A member's standard episode runs inside
// withResources({ kind: "free" }), and everything it asks for goes through
// memberSend() or freeOnly() below. The lock sits on the request itself, so a
// paid backup added anywhere above it still can't be reached.
//
// Outside withResources() (NEON's own shows, and everything while memberships
// are off) nothing changes.
import { AsyncLocalStorage } from "node:async_hooks";
import { DEFAULT_MEMBERSHIPS } from "@/lib/membership-plans";

export interface Resources {
  kind: "free" | "premium";
  /** The show's own cloned voices, from the plan's minutes. */
  clonedVoices: boolean;
  /** Voice services the member may use their own key for. */
  ownKeys: string[];
  /** What the member agreed to pay from their voice credit for this run. */
  credit: { userId: string; runId: string; capMicros: number } | null;
  /** The plan's longest episode. */
  maxMinutes: number;
  /** Free AI models this work may ask, standard or premium. */
  freeModels: string[];
}

const store = new AsyncLocalStorage<Resources>();

/** Undefined: no limits on what may be used. */
export const resources = (): Resources | undefined => store.getStore();
export const freeOnly = (): boolean => store.getStore()?.kind === "free";
/** For a member, standard or premium. False for NEON's own shows. */
export const forMember = (): boolean => store.getStore() !== undefined;
export const voiceCredit = () => store.getStore()?.credit ?? null;
/** Everyone but members on a plan may always use their own key. */
export const mayUseOwnKey = (service: string): boolean => store.getStore()?.ownKeys.includes(service) ?? true;
export const mayUseClonedVoices = (): boolean => store.getStore()?.clonedVoices === true;

export function withResources<T>(allowed: Resources | undefined, work: () => Promise<T>): Promise<T> {
  return allowed ? store.run(allowed, work) : work();
}

/** What a standard episode may use when its plan can't be read. */
export const FREE_RESOURCES: Resources = {
  kind: "free",
  clonedVoices: false,
  ownKeys: [],
  credit: null,
  maxMinutes: DEFAULT_MEMBERSHIPS.plans.listener.maxMinutes,
  freeModels: DEFAULT_MEMBERSHIPS.freeModels,
};

/** The answer a free model that isn't on the list gets, without being asked. */
export const NOT_ALLOWED_STATUS = 451;

/** Thrown when something would cost money. It should never be seen. */
export class PaidResourceError extends Error {}

type Send = (url: string, init: RequestInit) => Promise<Response>;

/** The same sender, unless this is for a member. A free model that isn't on the
 * list answers "no" for every member's episode, premium too, so the caller moves
 * on to the next one. For a standard episode anything that costs money throws. */
export function memberSend(send: Send): Send {
  const allowed = store.getStore();
  if (!allowed) return send;
  return async (url, init) => {
    let body: { model?: unknown; models?: unknown; plugins?: unknown; tools?: unknown } = {};
    try {
      body = JSON.parse(String(init.body));
    } catch {
      // Not a chat request: refused below, because it names no free model.
    }
    const model = typeof body.model === "string" ? body.model : "";
    // `models` is a list of stand-ins, and plugins and tools include paid web search.
    if (allowed.kind === "free" && (!model.endsWith(":free") || body.models || body.plugins || body.tools)) {
      throw new PaidResourceError(`A free episode can't use ${model || "this service"}.`);
    }
    if (model.endsWith(":free") && !allowed.freeModels.includes(model)) return new Response("This free model isn't used for members' episodes.", { status: NOT_ALLOWED_STATUS });
    return send(url, init);
  };
}

/** No free AI answered: busy, not broken. The episode waits and tries again.
 * A paid backup being refused means the same thing: the free ones had failed. */
export function outOfFreeCapacity(err: unknown): boolean {
  return err instanceof PaidResourceError || /No free AI model answered/.test(err instanceof Error ? err.message : String(err));
}
export class FreeCapacityError extends Error {
  constructor(what: string) {
    super(`No free AI model answered (${what}).`);
  }
}
