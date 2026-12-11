# Read this first (every agent, every tool, every time)

NEON keeps everything it knows in this repo. No one agent holds the answers.
If you stop, get rate limited, or crash, the next agent must be able to carry
on from these files alone.

## The source of truth

- **Code:** GitHub `main` of this repo. Local folders on any machine may be
  stale. Run `git fetch origin main` and work from a fresh branch or worktree
  off `origin/main`.
- **What is going on:** `board/BOARD.md`, the living board.
- **Details of each piece of work:** one file per task in `board/tasks/`.
- **Decisions Jimmy made:** `DECISIONS.md`.
- **How the stack is set up:** `NEON-SETUP.md`.

Chat, Linear, and an agent's memory are not the truth. If something matters,
it goes in these files.

## Start of a task

1. `git fetch origin main`. Write down the commit you start from.
2. Read `board/BOARD.md`. Find your task, or add it.
3. Open (or create from `board/templates/task.md`) its file in `board/tasks/`.
4. Claim it: on the board, move it to **Doing** with your name and the date.
   If someone else is already on it, pick something else or ask Jimmy.

## While you work

Update the task file's **Log** whenever you finish a step. Write it so an agent
that has never seen this conversation can pick up cold.

## End of a task, or when you are about to stop for any reason

Do this before you run out. A half-written handoff beats none.

1. Fill in the task file's **Handoff**: where the work is (branch, PR, files),
   what is done, what is not, and the very next step.
2. Move the task on the board: **Done**, **Waiting on Jimmy**, or back to
   **Up next** with a note.
3. Commit and push the board change with your work.

## Writing rules

- Plain words. Jimmy reads the board; no jargon, no vendor talk.
- Dates as YYYY-MM-DD. Name yourself (e.g. "Gizmo (Claude)", "Hermes").
- Say what you checked and what you did not. Never mark untested work done.
- Anything that costs money, deploys, or changes the database waits for Jimmy:
  put it under **Waiting on Jimmy** with the exact question.
