import { Card, CardBody, CardHeader, Divider, Grid, H1, H2, Pill, Row, Stack, Text, useHostTheme } from "cursor/canvas";

const mechanisms = [
  ["Attention", "Clear premise, purposeful structure, intelligible sound, and removal of nonessential tape reduce the listener's processing burden."],
  ["Transportation", "Scenes, stakes, and a through-line can make an episode easier to follow and emotionally absorbing."],
  ["Parasocial connection", "A reliably authentic, competent host and measured relevant self-disclosure can support a one-sided sense of relationship."],
  ["Identity & utility", "A precise listener problem and community language make the show easier to choose, recommend, and return to."],
];

const workflow = [
  ["1. Specify", "Define one listener, their recurring job-to-be-done, and the episode promise."],
  ["2. Prototype", "Create three pilots; get structured listener feedback before locking format or cadence."],
  ["3. Produce", "Pre-interview, plan story beats, record cleanly, and edit against the promise."],
  ["4. Package", "Use specific title/metadata/descriptions; make first lines earn a play without spoiling."],
  ["5. Measure", "Separate discovery, activation, completion, return, recommendation, and revenue."],
  ["6. Learn", "Run small, predeclared tests; keep a hypothesis and decision log."],
];

export default function PodcastingProducerPlaybook() {
  const theme = useHostTheme();
  return (
    <Stack gap={20} style={{ padding: 24, maxWidth: 1150, margin: "0 auto", color: theme.text.primary }}>
      <Stack gap={8}>
        <Row gap={8} align="center">
          <Pill tone="accent">Evidence brief</Pill>
          <Text size="sm" style={{ color: theme.text.muted }}>Podcast production · evidence reviewed October 2026</Text>
        </Row>
        <H1>What successful podcast producers do—and the psychology they responsibly use</H1>
        <Text style={{ maxWidth: 850, color: theme.text.secondary }}>
          The useful model is not “hack attention.” It is build a trustworthy, intelligible, repeatable listener experience; then test it against retention and recommendation behavior.
        </Text>
      </Stack>

      <Card>
        <CardHeader title="The operating principle" />
        <CardBody>
          <Text>
            Good production aligns a clear promise, a host the listener can trust, an episode structure that earns attention, and a feedback loop. Direct causal evidence for commercial growth remains limited: most evidence is observational, self-reported, or platform-specific.
          </Text>
        </CardBody>
      </Card>

      <Stack gap={10}>
        <H2>Listener mechanisms worth designing for</H2>
        <Grid columns={2} gap={12}>
          {mechanisms.map(([title, body]) => (
            <Card key={title} variant="default">
              <CardHeader title={title} />
              <CardBody><Text style={{ color: theme.text.secondary }}>{body}</Text></CardBody>
            </Card>
          ))}
        </Grid>
        <Text size="sm" style={{ color: theme.text.muted }}>
          Evidence supports associations among host/listener connection, attention, narrative transportation, and intended continued use—not a universal formula for downloads or revenue.
        </Text>
      </Stack>

      <Divider />
      <Grid columns={2} gap={28}>
        <Stack gap={10}>
          <H2>Producer behaviors</H2>
          <Stack gap={12}>
            {workflow.map(([step, body]) => (
              <Row key={step} gap={12} align="flex-start">
                <Text weight="semibold" style={{ minWidth: 85, color: theme.colors.accent }}>{step}</Text>
                <Text style={{ color: theme.text.secondary }}>{body}</Text>
              </Row>
            ))}
          </Stack>
        </Stack>
        <Stack gap={10}>
          <H2>Traits to cultivate</H2>
          <Text><b>Audience curiosity:</b> learn the listener’s context before deciding format.</Text>
          <Text><b>Editorial judgment:</b> protect the central question; cut material that does not serve it.</Text>
          <Text><b>Warm precision:</b> build rapport while preparing enough to test claims and ask useful follow-ups.</Text>
          <Text><b>Consistency without rigidity:</b> make the show recognizable; revise the format when evidence warrants it.</Text>
          <Text><b>Measurement humility:</b> distinguish a delivered download from a listen, and a listen from loyalty.</Text>
          <Card variant="borderless"><CardBody><Text size="sm" style={{ color: theme.text.muted }}>Avoid treating “authenticity” as forced disclosure. Consent, boundaries, factual care, and audience trust are production constraints—not optional growth tactics.</Text></CardBody></Card>
        </Stack>
      </Grid>

      <Divider />
      <Stack gap={8}>
        <H2>What to test, not merely believe</H2>
        <Text>Choose one metric per hypothesis: impression-to-play conversion for packaging; five-minute activation or early drop-off for openings; completion for episode structure; 7/30-day return for series value; voluntary sharing for recommendation. Compare releases at equal age and write the next decision before seeing results.</Text>
        <Text size="sm" style={{ color: theme.text.muted }}>Key sources: Tobin & Guadagno (2022, PLOS ONE); Schlütz & Hedder (2022); Reddy et al. (2021, ACL); Spotify for Creators; Apple Podcasts for Creators; IAB Tech Lab.</Text>
      </Stack>
    </Stack>
  );
}
