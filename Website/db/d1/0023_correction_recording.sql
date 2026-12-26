-- A factual edit of an already recorded episode must not replace its audio
-- until a fresh council check of the edited script has earned an A.
alter table episodes add column pending_correction text;
alter table episodes add column approved_correction text;
