-- Fact-check flags shown to listeners with an episode (JSON list, see
-- lib/corrections.ts). Null means no flag.
alter table episodes add column corrections text;
