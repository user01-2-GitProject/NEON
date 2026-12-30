-- A show's maker can stop other websites from showing its player (/embed).
-- 0026 belongs to the memberships branch (PR 550).
alter table shows add column embeds_off integer not null default 0;
