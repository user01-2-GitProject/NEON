-- The owner asked Rockefeller to act on this episode's notes, before any paid
-- AI is used: {"notes": "qa" | "fact-check", "asked_at": iso}. Null once done.
alter table runs add column fix_request text;
