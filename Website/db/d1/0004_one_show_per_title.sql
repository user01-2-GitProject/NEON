-- One person can't have two shows with the same title. The app and the website
-- create through the same route, which checks first; this index is the backstop
-- for two identical requests arriving at the same moment (double tap, retry).
-- Shows with no owner (network feeds) are not covered.
create unique index if not exists shows_user_title_uq
  on shows (user_id, lower(trim(title)))
  where user_id is not null;
