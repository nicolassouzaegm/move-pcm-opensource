-- Justificativa das entradas que não são venda. Rodar uma vez, depois de financeiro-painel.sql e antes de publicar a tela.
-- Nenhuma resposta já dada muda, e a tela anterior continua funcionando com a função nova.
begin;
alter table public.fin_painel_nomes
  add column justificativa text check (length(justificativa) between 1 and 300),
  add constraint fin_painel_nomes_justificada check (justificativa is null or cliente is false);

/* Trocar a assinatura exige recriar: duas versões com o mesmo nome deixariam a chamada antiga ambígua. */
drop function public.fin_painel_ensinar(text,text,uuid,boolean);
create function public.fin_painel_ensinar(p_lado text, p_chave text, p_categoria uuid, p_cliente boolean, p_justificativa text default null) returns void language plpgsql security definer set search_path='' as $$
declare v_texto text := case when p_cliente is false then nullif(btrim(p_justificativa),'') end;
begin
  perform fin_privado.exigir();
  insert into public.fin_painel_nomes as n (lado,chave,categoria_id,cliente,justificativa) values (p_lado,p_chave,p_categoria,p_cliente,v_texto)
  -- Repetir "não é" sem texto mantém a justificativa. Virar pagamento de cliente apaga.
  on conflict (lado,chave) do update set categoria_id=excluded.categoria_id, cliente=excluded.cliente,
    justificativa=case when excluded.cliente is false then coalesce(excluded.justificativa,n.justificativa) end;
  perform fin_privado.anotar('painel_ensinar', jsonb_build_object('lado',p_lado,'chave',p_chave,'categoria',p_categoria,'cliente',p_cliente,'justificativa',v_texto));
end $$;
revoke all on function public.fin_painel_ensinar(text,text,uuid,boolean,text) from public, anon, authenticated;
grant execute on function public.fin_painel_ensinar(text,text,uuid,boolean,text) to authenticated;
commit;
