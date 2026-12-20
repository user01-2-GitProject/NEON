alter table shows add column default_episode_art_url text;

create trigger attach_episode_cover after insert on episodes
when new.image_url is null
begin
  update episodes
  set image_url = (
    select '/episode-art/' || new.id || '?u=' || substr(default_episode_art_url, instr(default_episode_art_url, '?episode=') + 9)
    from shows where id = new.show_id
  )
  where id = new.id;
end;
