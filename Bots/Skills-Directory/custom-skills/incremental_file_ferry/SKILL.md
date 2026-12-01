# Ferry Incrementally Written Files

## Treat a new file as unfinished until it stops growing

- Check the size and modified time of a file you have not ferried before with `muse.exec` before you copy it.

- Treat a very small file that holds only a header as a stub, not as a finished result.

- Wait for a file that is only minutes old when the writer is known to take longer to finish, because a ferry that runs more often than the writer finishes will keep meeting stubs.

- Do not mark a file done in your state file when you first see it, because the first sighting may be the stub.

## Compare time size and hash never name alone

- Record the size, modified time, and hash of every file you ferry, and keep those values beside the file name in your state file.

- Compare the live source against the recorded values on every later run, even when the file name is already in your state file.

- Ferry the file again when any recorded value changed, because a changed value means the source grew after your first copy.

- Keep the destination copy until the new copy is verified, so a failed re-ferry never leaves the destination with less than it had.

## Re-ferry the finished version and say what changed

- Replace the stub on the destination with the finished file once the source has stopped growing.

- Verify the destination copy after the replacement by reading its size and hash again.

- Tell the next reader which version is now on the destination and what grew since the stub, so nobody mistakes the stub for the finished result.

- Flag a file that keeps growing past its usual finish time instead of copying it again and again.

## Available connectors

- [Google Drive](/opt/hatch/connectors/google_drive/CONNECTOR.md) for finding, downloading, and uploading the files you ferry.

- Use `muse.connector_search` to find other connectors and `muse.skill_search` to find related skills.

- If nothing here fits, look on the web for a maintained API or MCP server and set it up with [Custom Connectors and MCPs](/opt/muse/skills/custom-connector-setup/SKILL.md), or build a custom connector.

## Alternatives for better results

- Use the [Shared File Edit Safety](~/workspace/custom-skills/shared_file_edit_safety/SKILL.md) skill when you edit a shared file instead of copying it, because that skill covers the fresh download and hash check before an edit.

- Ask the writer for a done marker file when one is available, and wait for that marker instead of polling size and time.
