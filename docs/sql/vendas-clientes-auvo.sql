-- Os clientes das propostas acompanham os do PCM, que são lidos do Auvo a cada hora. Rodar depois de vendas-clientes-cpf.sql.
-- Só completa o que está em branco nas propostas e cria quem ainda não existe. Nada preenchido muda e nada vai para o Auvo.
create function vendas_privado.clientes_completar(c public.clients) returns void language plpgsql security definer set search_path='' as $$
declare m public.move_clients; doc text := regexp_replace(coalesce(c.tax_document,''),'\D','','g'); cobranca jsonb; rua text; lugar text[]; v_uf text; v_cidade text;
begin
  if c.auvo_id is null or c.auvo_id like 'PCM-TEST-%' then return; end if;
  if length(doc) not in (11,14) or exists(select 1 from public.move_clients x where x.cnpj=doc and (x.source,x.external_id) is distinct from ('auvo',c.auvo_id)) then doc:=null; end if;
  select * into m from public.move_clients x where x.source='auvo' and x.external_id=c.auvo_id for update;
  if not found then
    if not c.active or (doc is null and length(regexp_replace(coalesce(c.tax_document,''),'\D','','g')) in (11,14)) then return; end if;
    insert into public.move_clients(legal_name,trade_name,source,external_id) values(c.name,c.name,'auvo',c.auvo_id) returning * into m;
  end if;
  -- Sem endereço no Auvo, vale o de cobrança que já veio dele.
  cobranca:=case when m.extra->'billing_address'->>'uf' ~ '^[A-Za-z]{2}$' then m.extra->'billing_address' else '{}' end;
  rua:=coalesce(nullif(trim(m.address->>'raw'),''),nullif(trim(c.address),''),
    case when cobranca->>'street'<>'' then concat_ws(', ',cobranca->>'street',nullif(cobranca->>'number',''),nullif(cobranca->>'complement',''),nullif(cobranca->>'district',''),nullif(concat_ws(' - ',cobranca->>'city',upper(cobranca->>'uf')),''),nullif(cobranca->>'cep','')) end);
  lugar:=regexp_match(coalesce(rua,''),'(?:^|, )([^,]+?) - ([A-Z]{2})(?:,|$)');
  -- Cidade e UF entram juntas e só quando as duas estão em branco, para não misturar lugares.
  if coalesce(m.address->>'city','')='' and coalesce(m.address->>'uf','')='' then
    v_cidade:=coalesce(nullif(trim(c.city),''),lugar[1],nullif(trim(cobranca->>'city'),''));
    v_uf:=case when nullif(trim(c.city),'') is not null then nullif(trim(c.state),'') when lugar is not null then lugar[2] else upper(cobranca->>'uf') end;
  end if;
  update public.move_clients x set
    cnpj=coalesce(x.cnpj,doc),
    phone=case when trim(x.phone)='' then coalesce(trim(c.phone),'') else x.phone end,
    email=case when trim(x.email)='' then coalesce(trim(c.email),'') else x.email end,
    address=x.address||jsonb_strip_nulls(jsonb_build_object('raw',rua,'city',v_cidade,'uf',v_uf))
  where x.id=m.id and (x.cnpj,x.phone,x.email,x.address) is distinct from
    (coalesce(x.cnpj,doc),case when trim(x.phone)='' then coalesce(trim(c.phone),'') else x.phone end,case when trim(x.email)='' then coalesce(trim(c.email),'') else x.email end,x.address||jsonb_strip_nulls(jsonb_build_object('raw',rua,'city',v_cidade,'uf',v_uf)));
end $$;

create function vendas_privado.clientes_do_pcm() returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform vendas_privado.clientes_completar(new);
  return null;
exception when others then
  -- Um cadastro com problema nas propostas não pode parar a leitura do Auvo.
  raise warning 'Cliente % não completado nas propostas: %', new.id, sqlerrm;
  return null;
end $$;
revoke all on function vendas_privado.clientes_completar(public.clients), vendas_privado.clientes_do_pcm() from public, anon, authenticated;

create trigger vendas_clientes_novo after insert on public.clients for each row execute function vendas_privado.clientes_do_pcm();
create trigger vendas_clientes_mudou after update on public.clients for each row
  when ((new.auvo_id,new.tax_document,new.phone,new.email,new.address,new.city,new.state) is distinct from (old.auvo_id,old.tax_document,old.phone,old.email,old.address,old.city,old.state))
  execute function vendas_privado.clientes_do_pcm();

-- Completa agora os que já existem.
select count(vendas_privado.clientes_completar(c)) from public.clients c;
