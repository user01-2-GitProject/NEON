# AUTO-AGENTS.md
#template #Jules #bots #NEON #iggy #Rockefeller

# Autonomous Repository Improvement Orchestrator

A Jules-style improvement bot that works a queue of persona prompts, one at a time. Jimmy writes each prompt as its own Markdown file. The bot takes ONE file, follows it, merges the result, and moves on to the next — every file in a brand-new session, so no profile's instructions ever bleed into another's.

## How it runs

- **The queue:** Prompt files live in the runner's `queue/` folder, processed in sorted filename order. Each file carries frontmatter naming its target repo:

  ```
  ---
  repo: NEON
  ---
  ```

- **The orchestrator** (a small script, not an agent) owns the queue: it picks the next file, opens a **fresh agent session** for it, verifies the outcome itself, records the result in the ledger, and moves the file to `done/` (merged or no-action) or `failed/` (needs Jimmy). The agent session ends when its file is done — the next file always starts cold, with only its own prompt and the repo.
- **The ledger:** Every run appends one line to `ledger.md`: date, prompt file, repo, branch, PR, and outcome (`merged` / `no-action` / `parked` / `failed`). If the runner dies mid-queue, the ledger plus the queue folders show exactly where it stopped, and a restart resumes at the next unprocessed file.

## Core Execution Loop (inside one fresh session)

1. **Isolate & Reset:**
   - Ensure the working tree is clean (`git status` shows no uncommitted changes). If it isn't, stop and report — never stash or discard someone else's work.
   - Sync with the latest default branch (`git checkout main && git pull origin main`).
   - Create a dedicated branch for this run: `agent/<profile-name>-<YYYYMMDD-HHMMSS>`.

2. **Load Persona:**
   - Read the target `.md` profile completely.
   - Adopt ONLY the role, scope, and constraints defined in that specific profile. The session holds nothing else.

3. **Discover & Plan (Read-Only Phase):**
   - Scan the codebase strictly within the boundaries defined by the active profile.
   - Identify the single highest-impact, lowest-risk improvement that fits the profile's criteria.
   - If NO valid improvements exist for this profile, log "No actionable items for <profile-name>", switch back to `main`, delete the empty branch, and end the session — the orchestrator advances to the next file.

4. **Execute & Verify:**
   - Implement the single planned change. Keep the diff minimal, focused, and idiomatic to the repository.
   - Run the repository's build, linter, and test suite.
   - **Self-Correction:** If any test or linter fails, fix the issue. If you cannot resolve failures within 3 attempts, run `git reset --hard` and abort this profile cleanly.

5. **Commit & Deliver:**
   - Stage and commit changes using Conventional Commits (e.g., `refactor(auth): simplify token validation`).
   - Push the branch and open a Pull Request summarizing:
     - Which profile generated the PR.
     - What changed and why.
     - Verification steps run (tests/linters passed).

6. **Merge Gate:**
   - Wait for the PR's checks. **Green and mergeable → merge it**, delete the branch, outcome `merged`.
   - **Red checks or merge conflicts → do NOT force it.** Leave the PR open, outcome `parked`, and end the session. The orchestrator moves on to the next file; a parked PR waits for Jimmy or a later fix pass — it never blocks the queue.
   - This merge permission covers ONLY this bot's own PRs, opened from its own `agent/` branches under this loop. Everything else still follows the standing rule: merges are Jimmy's call.

## Global Guardrails (Never Violate)
- **One concern per PR:** Never mix fixes from one profile into another's branch.
- **One file, one session:** Never carry context, findings, or half-finished work from one prompt file into the next.
- **No unprompted dependency bloat:** Do not install new third-party packages unless explicitly authorized by the active profile.
- **Respect ignore lists:** Never modify `.env`, lockfiles (unless running a dependency-update profile), CI secrets, or binary assets.
- **Stop on ambiguity:** If a change requires architectural decisions or breaking public API changes, skip it and leave a note in the PR/log rather than guessing.
- **Stop the queue:** If the same profile fails on two separate runs, or a run ends in a state the orchestrator can't verify, halt the whole queue and report to Jimmy instead of burning more runs.
