// What lib/voice-stand-in.ts answers when the show's own voices can read, for
// tests that load one file with stand-ins for everything it imports.
module.exports = {
  castVoices: async (_job, cast) => ({ ...cast, out: null }),
  standInAfter: async () => false,
  forgetCast: async () => {},
  recast: (cast) => cast,
  recastFor: async (_db, cast) => cast,
  stillGiven: async () => true,
};
