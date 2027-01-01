set check_function_bodies=off;
-- Editar um agendamento da Agenda (dia, hora, cliente, equipamento, técnico e observação).
-- Mesmas conferências de pcm_appointment. Não envia nada ao Auvo nem ao cliente.
-- Retorno: drop function public.pcm_edit_appointment(text,date,time,uuid,uuid,uuid,text);
create or replace function public.pcm_edit_appointment(p_id text,d date,h time,customer uuid,eq uuid,tech uuid,obs text)
returns void language plpgsql security definer set search_path='' as $$
declare label text;
begin
 if not coalesce(pcm_private.is_admin(),false) or d is null or h is null or tech is null then raise exception 'Confira acesso, data, horário e técnico';end if;
 if eq is null then
  select concat_ws(' · ',to_char(h,'HH24:MI'),c.name,nullif(trim(obs),'')) into label from public.clients c where c.id=customer;
 else
  select concat_ws(' · ',to_char(h,'HH24:MI'),c.name,e.name,e.asset_code,nullif(trim(obs),'')) into label from public.equipment e join public.clients c on c.id=e.client_id where e.id=eq and e.active and c.id=customer;
 end if;
 if label is null or length(label)>200 then raise exception 'Confira equipamento e cliente ou reduza a observação (200 caracteres no total)';end if;
 if not exists(select 1 from public.profiles where id=tech and active and role in ('admin','technician')) then raise exception 'Técnico indisponível';end if;
 update public.plan_day_items set day=d,note=label,technician_id=tech,appointment_time=h,appointment_client=customer,appointment_equipment=eq,updated_by=auth.uid(),updated_at=now()
  where id=p_id and appointment_time is not null;
 if not found then raise exception 'Agendamento não localizado';end if;
end $$;
revoke execute on function public.pcm_edit_appointment(text,date,time,uuid,uuid,uuid,text) from public,anon;
grant execute on function public.pcm_edit_appointment(text,date,time,uuid,uuid,uuid,text) to authenticated;
