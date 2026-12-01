# Hermes Cron Reliability

## Prove the gateway will fire the job

- Check the gateway service is active before you create or restart a Hermes cron job on a remote box.

- Check the gateway service is enabled for boot and that linger is on for its user, so a stopped gateway comes back without a person logging in.

- Check the gateway unit carries Restart always, so a crash brings it back on its own.

- Treat a warning at job creation that the gateway is not running as a blocker, and fix the gateway before you trust the schedule.

- After any dashboard surgery, recheck the gateway is active, because killing a stale dashboard process has taken the gateway down with it.

- Prove each profile the job calls holds a credential before you trust its schedule, because a profile with no credential dies in seconds and leaves the slot empty.

- Check credential presence in the profile settings on the box, and name any profile that lacks one when you report it, because several profiles can share the same gap.

- Do not test a credential by logging in or requesting a code, because repeated login attempts can extend a provider lockout.

## Stamp the timezone at creation

- Stamp every Hermes cron job with an explicit timezone, using the timezone the user lives in, because a job without one defaults to the box clock.

- Read back the next run time after creation and confirm it matches the intended local time, because a box on Central European Time fires six hours early in Eastern Time.

- Restamp the timezone when you copy or recreate a job, because a copied job carries the old box default with it.

## Watch the start, not just the service

- Check the job actually started after its scheduled time, by looking for its session or progress on the box, because a gateway that is up does not prove a job started.

- Do not treat a service up check as watch duty, because the November 5 morning build died eleven seconds after firing while the gateway stayed up all night.

- Set the watch a few minutes after the job start time, and check again close to the publish deadline, so a dead start is caught while a restart can still land.

- Treat a job as started only when today's run directory exists on the box, because a session can look active while it replays a prior episode.

- Treat a resumed named session that passes a prior episode off as today as a dead start, even when its session or progress looks live, because the run's own say so does not prove it started today.

- Check the output names today before you call a start healthy, because a stale session replays the old episode file and its metadata.

## Restart a dead start once

- Relaunch a production job once as a fresh session when its start failed, and only once, so a transient connection failure does not eat the whole slot.

- Launch the fresh session without resume flags, and never re-fire the cron job into the same session, because a resume replays the stale session instead of starting today.

- Message the user only when a restart happened or when the restart also failed, and keep a healthy watch silent.

- Keep a prebuilt emergency episode ready, so a dead start still puts a show out on time when the restart cannot land.

## Validate a config edit and clear a stale dashboard

- Parse every Hermes profile config you edited before you restart the gateway, because an unquoted colon can stop the gateway from loading the profile.

- Quote any value that holds a colon followed by a space, then parse the file again after the edit.

- Check the dashboard process start time after a config fix, because a dashboard that started before the fix serves the old config from memory.

- Relaunch the dashboard fresh when it predates the fix, then verify it is ready on its port and the gateway is still active.

- Treat a repeat of the same parse error as a stale dashboard until you have checked the dashboard age, and do not report the config as still broken while the file parses.

## Available connectors

- Use `muse.connector_search` to find other connectors and `muse.skill_search` to find related skills.

- If nothing here fits, look on the web for a maintained API or MCP server and set it up with [Custom Connectors and MCPs](/opt/muse/skills/custom-connector-setup/SKILL.md), or build a custom connector.

## Alternatives for better results

- Verify a job start from the session log on the box instead of trusting the scheduler status, because the scheduler has reported a job complete while nothing was built.

- Keep the gateway check and the build start watch as separate jobs, because each one catches a failure the other cannot see.
