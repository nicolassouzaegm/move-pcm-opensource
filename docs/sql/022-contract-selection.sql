create or replace function public.pcm_create_contract(p_client uuid,p_equipment uuid,p_expected_client uuid,p_starts date,p_ends date,p_active boolean,p_transfer_reason text default null) returns uuid language plpgsql security invoker set search_path='' as $$
declare e public.equipment%rowtype; c public.clients%rowtype; new_id uuid;
begin
if not pcm_private.is_admin() then raise exception 'Acesso restrito à gestão';end if;
if p_starts is null or p_active is null or (p_ends is not null and p_ends<p_starts) then raise exception 'Vigência inválida';end if;
perform pg_advisory_xact_lock(90301);
perform pg_advisory_xact_lock(hashtextextended(p_equipment::text,0));
select * into e from public.equipment where id=p_equipment and active;
if not found or e.client_id is distinct from p_expected_client then raise exception 'Vínculo alterado ou equipamento indisponível. Atualize a consulta.';end if;
select * into c from public.clients where id=p_client and active;
if not found then raise exception 'Cliente indisponível';end if;
if coalesce(e.auvo_id like 'PCM-TEST-%',false) is distinct from coalesce(c.auvo_id like 'PCM-TEST-%',false) then raise exception 'Não é permitido misturar cadastro real e homologação';end if;
if e.client_id is distinct from p_client then
 if not p_active then raise exception 'Para contrato inativo, regularize o vínculo separadamente';end if;
 if coalesce(length(btrim(p_transfer_reason)),0) not between 1 and 2000 then raise exception 'Informe a justificativa da transferência';end if;
 perform pcm_private.regularize_equipment(e.id,e.client_id,p_client,'dismantled',p_transfer_reason);
end if;
insert into public.contracts(equipment_id,client_id,starts_on,ends_on,active) values(p_equipment,p_client,p_starts,p_ends,p_active) returning id into new_id;
return new_id;
end $$;
revoke all on function public.pcm_create_contract(uuid,uuid,uuid,date,date,boolean,text) from public,anon;
grant execute on function public.pcm_create_contract(uuid,uuid,uuid,date,date,boolean,text) to authenticated;
notify pgrst,'reload schema';