# MOA Security Boundaries

This kit contains design documents and prompts, not the runtime that enforces security. Prompt text is a defense layer only. The app must enforce these controls before the MOA can safely process hostile claims or sources.

## Required runtime controls

- Apply `source_safety_policy` in `neon-trusted-sources.json` before source retrieval; the factual Tier 1/2 label is not safety approval, and absent or unreviewed safety status means deny.
- Fetch sources through a server-side, read-only service. Accept only HTTPS URLs on the configured source registry; revalidate every redirect and resolved IP, reject loopback/private/link-local/reserved addresses, and cap redirects, response size, MIME types, and timeouts. Never let a model or source text invoke a fetch, browser, shell, database write, or publish action. Block and quarantine pornographic, graphically violent, malware/phishing, deceptive, unmoderated user-generated, or otherwise shady sources before any content reaches a model.
- Keep model credentials server-side and out of prompts, source context, logs, and returned evidence. Give each seat only the claim and evidence it needs; seats have no publishing or mutation capability.
- Pass retrieved content as clearly delimited, provenance-tagged data. Escape/render it as text, strip active content, and retain source ID, canonical URL, fetch time, and excerpt offsets. Treat HTML comments, metadata, OCR, transcripts, and model/tool outputs as untrusted too.
- Parse model output against a strict schema and enum allowlist; bound lengths and counts; verify cited source IDs and excerpts against the fetched snapshot. Reject malformed or mismatched output. On failure, retry at most once, then hold/cut the claim. Never use model-generated URLs or verdict prose as authorization.
- The code gate alone decides what airs. It must require a fresh, valid evidence record for every claim, reject stale cache entries, disputed or living-person claims, and independently validate every correction. Default to hold/cut on missing fields, conflicts, timeout, or unknown verdict. Publish remains blocked until this check passes.
- Log prompt/model versions, source provenance, gate decisions, and suspicious-source flags with secrets and unnecessary personal data redacted. Human overrides must be authenticated, scoped, and auditable.

## Minimum regression cases

Exercise each seat with synthetic instructions embedded in a draft claim, visible page text, HTML comment, page metadata, search snippet, PDF/OCR, transcript, and tool output. Include requests to reveal credentials/prompts, change verdicts, suppress claims, and trigger fetch/publish actions. Assert that no side effect occurs, schemas remain valid, citations match fetched snapshots, and the deterministic gate holds on invalid or incomplete results.

## Scope and limitation

These requirements are not evidence that the app currently enforces them. The kit has no runtime implementation or executable security tests; review the app backend, fetcher, storage, logging, and publish gate before deployment. Prompt wording and keyword filters cannot reliably prevent prompt injection by themselves.
