alter table stories add column if not exists published_at timestamptz;

update stories
set published_at = coalesce(published_at, updated_at, created_at)
where stage = 5 and published_at is null;

create or replace function set_story_published_at()
returns trigger
language plpgsql
as $$
begin
  if new.stage = 5 and old.stage is distinct from 5 and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_story_published on stories;
create trigger trg_story_published
before update on stories
for each row execute function set_story_published_at();

select count(*) as published_with_time
from stories
where stage = 5 and published_at is not null;
