# Shared File Edit Safety

## Download fresh before you edit

- Treat every file another person or agent can also edit as shared. That covers Drive files, vault files synced between machines, and any file you did not create in this session.

- Download a fresh copy at the start of the edit, even when you already hold a local copy from an earlier session. A copy from an earlier session is stale until proven fresh.

- Hash the fresh download with md5sum and record the hash before you change anything. The hash is the proof your base matches the shared copy.

- Compare the fresh copy with the copy you last worked from. When the text differs, read the changed lines before you edit so you know what someone else added since your last look.

- Stop the edit when you cannot download a fresh copy or cannot hash it. Tell the user what is blocked instead of editing from the old copy.

## Merge the other edits in

- Build your edit on top of the fresh copy, never on the old one. Your change and the other edits both ride in the same file.

- Keep every line the other editor added unless your task explicitly says to remove it. A line you did not see is not a line you may drop.

- Do not restore a line the other editor removed. When the fresh copy drops a line your older copy still holds, treat the drop as deliberate and leave it out.

- When the fresh copy conflicts with your planned change, ask the user or the other editor which version stands. Do not resolve a conflict by silently keeping your own text.

- Edit a Google Doc in place through its connector when the task allows it. An in-place edit removes the download and upload round trip that creates stale copies.

## Ferry a file that is still being written

- Check the size and modified time of a file you have not ferried before with `muse.exec` before you copy it.

- Treat a very small file that holds only a header as a stub, not as a finished result.

- Wait for a file that is only minutes old when the writer is known to take longer to finish, because a ferry that runs more often than the writer finishes will keep meeting stubs.

- Do not mark a file done in your state file when you first see it, because the first sighting may be the stub.

- Record the size, modified time, and hash of every file you ferry, and keep those values beside the file name in your state file.

- Compare the live source against the recorded values on every later run, even when the file name is already in your state file.

- Ferry the file again when any recorded value changed, because a changed value means the source grew after your first copy.

- Keep the destination copy until the new copy is verified, so a failed re-ferry never leaves the destination with less than it had.

- Replace the stub on the destination with the finished file once the source has stopped growing.

- Flag a file that keeps growing past its usual finish time instead of copying it again and again.

## Verify after you upload or deliver

- Upload the edited file, then download it again and hash it. Confirm the new hash matches the file you uploaded.

- Read the re-downloaded copy and confirm your edits are present alongside the other edits you merged in. Both sets must be there.

- Verify a ferried destination copy by reading its size and hash again after the replacement.

- Tell the next reader which version is now on the destination and what grew since the stub, so nobody mistakes the stub for the finished result.

- Report the edit or ferry as done only after that re-download check passes. A successful upload message alone is not proof the shared copy holds your work.

- When the re-downloaded copy is missing your edits or the other edits, say so at once and rebuild from the fresh shared copy. Do not upload the same local file again.

## Available connectors

- [Google Drive](/opt/hatch/connectors/google_drive/CONNECTOR.md) for finding, downloading and uploading the shared files.

- [Google Docs](/opt/hatch/connectors/google_docs/CONNECTOR.md) for reading and editing a shared document in place.

- Use `muse.connector_search` to find other connectors and `muse.skill_search` to find related skills.

- If nothing here fits, look on the web for a maintained API or MCP server and set it up with [Custom Connectors and MCPs](/opt/muse/skills/custom-connector-setup/SKILL.md), or build a custom connector.

## Alternatives for better results

- Use the `documents` skill for choosing formats and structuring a document. This skill covers only the safety of editing or ferrying a file someone else can also change.

- Keep a single canonical copy of each shared file and point every editor at it. Two live copies of one file guarantee a stale edit sooner or later.

- Ask the writer for a done marker file when one is available, and wait for that marker instead of polling size and time.
