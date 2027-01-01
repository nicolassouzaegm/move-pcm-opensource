set check_function_bodies=off;
-- Registro de homologação separado de pcm_nfse e da receita contábil.
-- Não concede acesso direto a clientes autenticados: leitura/escrita apenas pela Edge Function de gestão.
create table if not exists public.pcm_nfse_documentos_teste(
 batch uuid primary key,
 ambiente text not null default '2' check(ambiente='2'),
 id_dps text not null unique check(id_dps ~ '^DPS[0-9]{8}[0-9A-Z]{14}[0-9]{20}$'),
 chave text not null unique check(chave ~ '^[0-9]{9}[0-9A-Z]{14}[0-9]{22}[0-9A-Z]{4}[0-9]$'),
 numero text not null check(numero ~ '^[0-9]{1,13}$'),
 xml text not null check(octet_length(xml) between 1 and 2000000),
 sha256 text not null check(sha256 ~ '^[0-9a-f]{64}$'),
 certificado_sha256 text not null check(certificado_sha256 ~ '^[0-9a-f]{64}$'),
 versao_xsd text not null check(versao_xsd='1.02-20261208-restrita'),
 pacote_xsd_sha256 text not null check(pacote_xsd_sha256='1674752917cda3f7d7ba318c4550e2dd9a1c5af93009680f24f42616db4529e3'),
 validado_em timestamptz not null default now(),
 check(substring(chave from 8 for 1)='2'),
 check(substring(chave from 1 for 7)=substring(id_dps from 4 for 7)),
 check(substring(chave from 9 for 15)=substring(id_dps from 11 for 15)),
 check(substring(chave from 41 for 5)=substring(id_dps from 26 for 5)),
 check(substring(chave from 24 for 13)=lpad(numero,13,'0'))
);
alter table public.pcm_nfse_documentos_teste enable row level security;
revoke all on public.pcm_nfse_documentos_teste from public,anon,authenticated,service_role;
grant select,insert on public.pcm_nfse_documentos_teste to service_role;
comment on table public.pcm_nfse_documentos_teste is 'Homologação SEFIN: sem validade fiscal, somente XML validado; nunca usar para fechar cobrança.';
