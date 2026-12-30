// What the membership modules answer while memberships are switched off, for
// tests that load one file with stand-ins for everything it imports.
module.exports = {
  "@/lib/resources": require("../../lib/resources.ts"),
  "@/lib/membership": {
    liveMemberships: async () => null,
    resourcesForRun: async () => undefined,
    showLengthRefusal: async () => null,
  },
  "@/lib/free-queue": { pumpFreeQueue: async () => 0, startWith: () => async () => {}, waitAgain: async () => false },
  "@/lib/jobs": { enqueueJob: async () => {} },
  "@/lib/member-episode": { makeMemberEpisode: async () => { throw new Error("memberships are off"); } },
};
