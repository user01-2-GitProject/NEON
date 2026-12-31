// What people read and sign when they donate their voice. The page shows these
// words and the website keeps them word for word, so both come from here.
// DRAFT: a lawyer has to read them before a real person signs.
// This file must stay import-free: the page loads it in the browser.

export const AGREEMENT_VERSION = "2026-12-31 draft";

export const LIMITS = [
  { id: "politics", label: "Politics" },
  { id: "religion", label: "Religion" },
  { id: "swearing", label: "Swearing" },
  { id: "ads", label: "Ads" },
] as const;
export type Limit = (typeof LIMITS)[number]["id"];

export const AGREEMENT: { title: string; points: string[] }[] = [
  {
    title: "What happens",
    points: [
      "Needlessly Engineered Online Network LLC (\"NEON\") records you and makes a computer copy of your voice.",
      "A computer at Cloudflare, the company that runs our website, turns what you read into text to check the words, and keeps nothing. A person at NEON listens before anyone can use your voice.",
      "Any member can then pick it for a made-up host, on free shows and paid ones.",
      "The host will say things you never said. NEON says that its voices are made by AI.",
      "This is a gift. NEON can earn money from those shows. You aren't paid.",
    ],
  },
  {
    title: "What we don't allow",
    points: [
      "Sexual content, scams, threats or hate.",
      "Anyone using it to pretend to be you.",
      "Anything you tick below.",
      "NEON won't sell your recording or the copy, or give them to anyone else to use.",
    ],
  },
  {
    title: "Where it's kept, and for how long",
    points: [
      "Your recording stays in NEON's own storage. NEON's own computers borrow it while they read a piece aloud, and keep nothing.",
      "We keep it until you take it back, or for 2 years after we last hear from you. Then we delete it for good.",
      "We keep this page with your name and state on it, without any sound, as proof that you said yes.",
    ],
  },
  {
    title: "If you take it back",
    points: [
      "You can do that anytime, with one button on the website, or by writing to NEON. You don't need a reason.",
      "No new episode uses your voice, and we delete the recording and the copy. One that was already made but isn't out yet loses that recording, and is read in another voice before it comes out.",
      "Episodes already out stay up, without your name on them. You can report any of them.",
    ],
  },
];

export const ABOUT_ME = "I'm 18 or older, the voice I'm about to record is my own, and nobody is making me do this.";
export const I_AGREE = "I agree to NEON recording and copying my voice, and using it the way this page says.";

/** The words as they were signed, with the choices on the page. */
export function agreementText(limits: readonly string[]): string {
  const out = LIMITS.filter((l) => limits.includes(l.id)).map((l) => l.label.toLowerCase());
  return [
    ...AGREEMENT.map((s) => [s.title, ...s.points.map((p) => `- ${p}`)].join("\n")),
    `Keep my voice out of: ${out.length ? out.join(", ") : "nothing ticked"}.`,
    `Ticked: ${ABOUT_ME}`,
    `Ticked: ${I_AGREE}`,
  ].join("\n\n");
}

/** Where we can't take a donation yet: Illinois' law on voiceprints needs a
 * lawyer first, and nobody has looked at the law outside the United States. */
export const CLOSED_STATES: Readonly<Record<string, string>> = {
  Illinois: "We can't take voices from Illinois yet. Its law on voice copies is strict, and we want to get it right first.",
  "Outside the US": "We can only take voices from the United States for now.",
};
export const STATES = [
  "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut", "Delaware", "District of Columbia", "Florida", "Georgia",
  "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa", "Kansas", "Kentucky", "Louisiana", "Maine", "Maryland", "Massachusetts", "Michigan",
  "Minnesota", "Mississippi", "Missouri", "Montana", "Nebraska", "Nevada", "New Hampshire", "New Jersey", "New Mexico", "New York",
  "North Carolina", "North Dakota", "Ohio", "Oklahoma", "Oregon", "Pennsylvania", "Rhode Island", "South Carolina", "South Dakota",
  "Tennessee", "Texas", "Utah", "Vermont", "Virginia", "Washington", "West Virginia", "Wisconsin", "Wyoming", "Outside the US",
];

export const REPORT_REASONS = [
  { id: "mine", label: "This is my voice, and I didn't give it" },
  { id: "pretending", label: "It pretends to be a real person" },
  { id: "harmful", label: "It's sexual, hateful, a threat or a scam" },
  { id: "limits", label: "It's about something the donor didn't want" },
  { id: "other", label: "Something else" },
] as const;

export const TURN_DOWN_REASONS = [
  { id: "unclear", label: "Hard to hear", toDonor: "It was hard to hear. A quieter room would help." },
  { id: "words", label: "The words don't match", toDonor: "The words didn't match the lines on the page." },
  { id: "young", label: "Sounds under 18", toDonor: "We can only take voices of adults, and we couldn't be sure." },
  { id: "someone", label: "Not their own voice", toDonor: "We couldn't be sure that it's your own voice, live." },
  { id: "several", label: "More than one person", toDonor: "We heard more than one person." },
] as const;

/** "Kept out of politics and swearing", or null when anything goes. */
export function keptOutOf(limits: readonly string[]): string | null {
  const out = LIMITS.filter((l) => limits.includes(l.id)).map((l) => l.label.toLowerCase());
  return out.length ? `Kept out of ${out.length > 1 ? `${out.slice(0, -1).join(", ")} and ${out[out.length - 1]}` : out[0]}` : null;
}
