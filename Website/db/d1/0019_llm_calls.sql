-- One row per AI call made for an episode, so dollars per aired episode can be
-- added up by job (writer, council, decider, ...). usd is what OpenRouter
-- billed; null when the answer carried no price. No foreign key: the spend
-- happened even if the show is deleted later.
create table llm_calls (
  id integer primary key,
  run_id text not null,
  job text not null,
  model text not null,
  usd real,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index idx_llm_calls_run on llm_calls(run_id);
create index idx_llm_calls_created on llm_calls(created_at);
