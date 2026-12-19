-- Shows narrated in Muse (jimmy, 2026-12-15): the script goes out to Muse
-- and the finished mp3 comes back. The admin page's network schedule marks
-- them with an "M", like jimmy's schedule sheet. Set from /admin.
alter table shows add column made_with_muse integer not null default 0;
