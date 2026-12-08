-- Synchronize the complete Editorial Sheet across linked language editions.
-- Descriptions, FR/EN narration, optional slideshow soundtrack and ordered slides
-- are shared. Scripts, dialogue, episodes and other production pages remain independent.

create or replace function public.save_dossier_editorial_sheet(
  p_dossier_id text,
  p_content text,
  p_media_url text,
  p_images jsonb
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_group_id uuid;
  v_dossier_ids text[];
  v_target_id text;
  v_title text;
  v_original_language text;
  v_existing_content text;
  v_existing_json jsonb;
  v_incoming jsonb;
  v_new_content jsonb;
  v_local_fr_audio text;
  v_local_en_audio text;
  v_local_media_url text;
  v_local_images jsonb;
  v_page_exists boolean;
  v_count integer := 0;
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_admin() and not exists (
    select 1
    from public.dossier d
    where d.id = p_dossier_id
      and (
        d.created_by_id = auth.uid()::text
        or lower(coalesce(d.created_by, '')) = v_email
      )
  ) then
    raise exception 'You cannot edit this production';
  end if;

  begin
    v_incoming := coalesce(nullif(p_content, ''), '{}')::jsonb;
  exception when others then
    raise exception 'Editorial description payload must be valid JSON';
  end;

  if jsonb_typeof(v_incoming) <> 'object' then
    raise exception 'Editorial description payload must be a JSON object';
  end if;

  if p_images is not null and jsonb_typeof(p_images) <> 'array' then
    raise exception 'Editorial slides must be a JSON array';
  end if;

  if p_images is not null and jsonb_array_length(p_images) > 100 then
    raise exception 'Editorial sheets support at most 100 slides';
  end if;

  select m.group_id
    into v_group_id
  from public.dossier_editorial_group_member m
  where m.dossier_id = p_dossier_id;

  if v_group_id is null then
    v_dossier_ids := array[p_dossier_id];
  else
    select array_agg(m.dossier_id order by m.dossier_id)
      into v_dossier_ids
    from public.dossier_editorial_group_member m
    where m.group_id = v_group_id;
  end if;

  if not public.is_admin() and exists (
    select 1
    from public.dossier d
    where d.id = any(v_dossier_ids)
      and not (
        d.created_by_id = auth.uid()::text
        or lower(coalesce(d.created_by, '')) = v_email
      )
  ) then
    raise exception 'All linked productions must be owned by you to synchronize their editorial sheets';
  end if;

  foreach v_target_id in array v_dossier_ids loop
    select d.title, d.original_language
      into v_title, v_original_language
    from public.dossier d
    where d.id = v_target_id;

    if not found then
      raise exception 'A linked production no longer exists';
    end if;

    select p.content, p.media_url, p.images
      into v_existing_content, v_local_media_url, v_local_images
    from public.dossier_page p
    where p.dossier_id = v_target_id
      and p.page_type = 'editorial_presentation'
    for update;

    v_page_exists := found;

    if v_page_exists then
      begin
        v_existing_json := coalesce(nullif(v_existing_content, ''), '{}')::jsonb;
        if jsonb_typeof(v_existing_json) <> 'object' then
          v_existing_json := '{}'::jsonb;
        end if;
      exception when others then
        v_existing_json := jsonb_build_object(
          'version', 1,
          'frText', case when v_original_language = 'fr' then coalesce(v_existing_content, '') else '' end,
          'enText', case when v_original_language = 'en' then coalesce(v_existing_content, '') else '' end
        );
      end;

      v_local_fr_audio := coalesce(v_existing_json ->> 'frAudioUrl', '');
      v_local_en_audio := coalesce(v_existing_json ->> 'enAudioUrl', '');
      v_local_media_url := coalesce(v_local_media_url, '');
      v_local_images := coalesce(v_local_images, '[]'::jsonb);
    else
      v_existing_json := '{}'::jsonb;
      v_local_fr_audio := '';
      v_local_en_audio := '';
      v_local_media_url := '';
      v_local_images := '[]'::jsonb;
    end if;

    -- Supplied narration values are shared across every linked language edition.
    -- If a legacy caller omits a narration field, preserve that field on each edition.
    if v_incoming ? 'frAudioUrl' then
      v_local_fr_audio := coalesce(v_incoming ->> 'frAudioUrl', '');
    end if;
    if v_incoming ? 'enAudioUrl' then
      v_local_en_audio := coalesce(v_incoming ->> 'enAudioUrl', '');
    end if;

    -- A supplied empty soundtrack or empty slide array deliberately clears the shared media.
    -- NULL means the caller did not supply that media field and leaves its current value intact.
    v_local_media_url := coalesce(p_media_url, v_local_media_url, '');
    v_local_images := coalesce(p_images, v_local_images, '[]'::jsonb);

    v_new_content := jsonb_set(v_existing_json, '{version}', '1'::jsonb, true);
    v_new_content := jsonb_set(v_new_content, '{frText}', to_jsonb(coalesce(v_incoming ->> 'frText', '')), true);
    v_new_content := jsonb_set(v_new_content, '{enText}', to_jsonb(coalesce(v_incoming ->> 'enText', '')), true);
    v_new_content := jsonb_set(v_new_content, '{frAudioUrl}', to_jsonb(v_local_fr_audio), true);
    v_new_content := jsonb_set(v_new_content, '{enAudioUrl}', to_jsonb(v_local_en_audio), true);

    if v_page_exists then
      update public.dossier_page
      set
        content = v_new_content::text,
        media_url = v_local_media_url,
        images = v_local_images,
        updated_date = now()
      where dossier_id = v_target_id
        and page_type = 'editorial_presentation';
    else
      insert into public.dossier_page (
        dossier_id,
        page_type,
        title,
        content,
        media_url,
        images,
        "order",
        created_by_id,
        created_by
      )
      values (
        v_target_id,
        'editorial_presentation',
        coalesce(v_title, 'Editorial presentation'),
        v_new_content::text,
        v_local_media_url,
        v_local_images,
        0,
        auth.uid()::text,
        v_email
      );
    end if;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.save_dossier_editorial_sheet(text, text, text, jsonb) from public, anon;
grant execute on function public.save_dossier_editorial_sheet(text, text, text, jsonb) to authenticated;

comment on function public.save_dossier_editorial_sheet(text, text, text, jsonb)
is 'Atomically synchronizes FR/EN descriptions, narration, optional slideshow soundtrack and ordered slides across linked Dossier language editions. Other production content remains independent.';
