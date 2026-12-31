// The voice menu: which services a show can be read by, where a member gets a
// key of their own, and what NEON charges for using its own. Prices and
// switches are settings (lib/membership-plans.ts, voiceServices). Safe in the
// browser. Pages get it from GET /api/voice-services.

/** clone: the show's own cloned voices, spoken by NEON's machine. */
export const VOICE_SERVICES = ["fish", "assemblyai", "elevenlabs", "clone"] as const;
export type VoiceService = (typeof VOICE_SERVICES)[number];
export const isVoiceService = (v: unknown): v is VoiceService => (VOICE_SERVICES as readonly unknown[]).includes(v);

export interface VoiceServiceRules {
  /** Members may use a key of their own. */
  own: boolean;
  /** Members may use NEON's key and pay with voice credit. */
  company: boolean;
  /** The service's own price for a letter, in millionths of a dollar. */
  listMicros: number;
  /** NEON's price for a letter. 0: not sold. */
  priceMicros: number;
  /** A link that pays NEON when someone signs up through it. Empty: none. */
  referralUrl: string;
}

/** What is off here isn't offered yet. */
export const DEFAULT_VOICE_SERVICES: Record<VoiceService, VoiceServiceRules> = {
  fish: { own: true, company: true, listMicros: 15, priceMicros: 0, referralUrl: "" },
  assemblyai: { own: true, company: false, listMicros: 15, priceMicros: 0, referralUrl: "" },
  elevenlabs: { own: false, company: false, listMicros: 80, priceMicros: 0, referralUrl: "" },
  clone: { own: false, company: true, listMicros: 0, priceMicros: 0, referralUrl: "" },
};

/** Letters in a minute of speech, measured on NEON's own recordings. Only for
 * showing prices by the minute: people pay for the letters that were read. */
export const LETTERS_A_MINUTE = 900;

// Each address was opened on the service's own site on Dec 30 2026.
const ABOUT: Record<VoiceService, { name: string; keyUrl: string | null; pricesUrl: string | null; steps: string[] }> = {
  fish: {
    name: "Fish Audio",
    keyUrl: "https://fish.audio/app/developers/api-keys/",
    pricesUrl: "https://docs.fish.audio/developer-guide/models-pricing/pricing-and-rate-limits",
    steps: ["Sign up at Fish Audio and add some credit.", "Press Create API Key, keep Scoped, and pick tts:write. You can set a spending cap there too.", "Copy the key and paste it here. Fish shows it only once."],
  },
  assemblyai: {
    name: "AssemblyAI",
    keyUrl: "https://www.assemblyai.com/dashboard/signup",
    pricesUrl: "https://www.assemblyai.com/pricing",
    steps: ["Sign up at AssemblyAI.", "Open Workspace, then Manage, then API Keys, and press Create New API Key.", "Copy the key and paste it here."],
  },
  elevenlabs: {
    name: "ElevenLabs",
    keyUrl: "https://elevenlabs.io/app/developers/api-keys",
    pricesUrl: "https://elevenlabs.io/pricing/api",
    steps: ["Sign up at ElevenLabs and pick a paid plan. The free one doesn't allow podcasts that earn money.", "Create an API key. You can give it a credit limit there.", "Copy the key and paste it here."],
  },
  clone: { name: "Your show's own cloned voice", keyUrl: null, pricesUrl: null, steps: [] },
};

export const serviceName = (id: VoiceService): string => ABOUT[id].name;

/** Cents a minute, to a tenth of a cent. */
const perMinute = (micros: number) => Math.round((micros * LETTERS_A_MINUTE) / 1000) / 10;

/** The menu, own keys first. `saved`: services this person has a key for. */
export function voiceMenu(services: Record<VoiceService, VoiceServiceRules>, creditOpen: boolean, saved: Partial<Record<string, boolean>> = {}) {
  return VOICE_SERVICES.map((id) => {
    const rules = services[id];
    const { name, keyUrl, pricesUrl, steps } = ABOUT[id];
    const sold = creditOpen && rules.company && rules.priceMicros > 0;
    return {
      id,
      name,
      // Names only: nothing here says the service works with NEON.
      credit: id === "clone" ? "Voice by Chatterbox" : `Voice by ${name}`,
      own_key: keyUrl === null ? null : {
        open: rules.own,
        saved: Boolean(saved[id]),
        cents_per_minute: perMinute(rules.listMicros),
        key_url: rules.referralUrl || keyUrl,
        prices_url: pricesUrl,
        steps,
        // The services' rules: this has to stand next to the link.
        disclosure: rules.referralUrl ? "NEON earns money if you sign up through this link." : null,
      },
      neon_key: {
        open: sold,
        cents_per_minute: rules.priceMicros > 0 ? perMinute(rules.priceMicros) : null,
        cents_per_1000_letters: rules.priceMicros > 0 ? rules.priceMicros / 10 : null,
      },
      // What bringing a key saves, in hundredths of NEON's price.
      own_key_saves_percent: sold && rules.own && rules.listMicros < rules.priceMicros ? Math.round((1 - rules.listMicros / rules.priceMicros) * 100) : null,
    };
  });
}
