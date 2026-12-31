-- Which voice services read an episode, and whether they stood in for another
-- one: {"by":["edge"],"instead_of":"kokoro"}. Empty for older episodes, whose
-- pages go by runs.tts_provider.
alter table episodes add column voices text;
