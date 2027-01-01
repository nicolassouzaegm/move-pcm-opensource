#!/usr/bin/env bash
# Apenas PostgreSQL efêmero sem rede, com dados sintéticos.
set -euo pipefail
cd "$(dirname "$0")/.."
box=$(docker run --rm -d --network none -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine)
trap 'docker stop "$box" >/dev/null' EXIT
verificacao=scripts/ubuntu/backup/verificacao.sql
function ponto_psql() { docker exec -i "$box" psql -XqAt -v ON_ERROR_STOP=1 -U postgres "$@"; }
for i in {1..60}; do docker exec "$box" pg_isready -U postgres -h 127.0.0.1 >/dev/null 2>&1 && break; sleep 1; done
ponto_psql <<'SQL'
create role authenticated; create role anon; create role service_role;
create schema auth; create schema extensions; create extension pgcrypto schema extensions;
create function auth.uid() returns uuid language sql stable as $$select current_setting('teste.uid')::uuid$$;
-- Estrutura mínima para executar também os testes de perfil do backup antigo.
create table auth.users(id uuid,encrypted_password text);
create table clients(id uuid); create table equipment(id uuid); create table visits(id uuid);
grant select on clients,equipment,visits to authenticated;
create function vendas_tenho_acesso() returns boolean language sql as $$select false$$;
create function pcm_management_snapshot() returns jsonb language sql as $$select '{}'::jsonb$$;
create function pcm_case_snapshot() returns jsonb language sql as $$select '{}'::jsonb$$;
create function pcm_integrity_report() returns jsonb language sql as $$select '{}'::jsonb$$;
create schema storage; create schema pcm_private;
create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text,name text);
create table profiles(id uuid primary key,name text,role text,active boolean,must_change_password boolean,job_title text);
create function pcm_private.is_admin() returns boolean language sql as $$select true$$;
create function fin_tenho_acesso() returns boolean language sql as $$select false$$;
insert into profiles values('00000000-0000-4000-8000-000000000001','Teste','admin',true,false,'');
SQL
# Antes da 080, o relatório precisa continuar idêntico ao produzido pelo verificador anterior.
legado=$(sed '/^-- Move Ponto/,$d' "$verificacao" | ponto_psql -1 -f -)
test -n "$legado"
test "$(ponto_psql -1 -f - < "$verificacao")" = "$legado"
echo 'Compatibilidade com o relatório sem Move Ponto conferida.'
ponto_psql -1 -f - < docs/sql/080-move-ponto.sql
ponto_psql -1 -f - < docs/sql/081-move-ponto-interno.sql
ponto_psql >/dev/null <<'SQL'
insert into profiles values('00000000-0000-4000-8000-000000000002','Interno','technician',true,false,'');
set teste.uid='00000000-0000-4000-8000-000000000002';
set role authenticated;
select ponto_interno_registrar(gen_random_uuid());
select ponto_interno_registrar(gen_random_uuid());
SQL
ponto_psql <<'SQL'
insert into ponto_teste.vinculos values('00000000-0000-4000-8000-000000000001',true,'00000000001',null,'',null,0);
SQL
pids=()
for i in {1..16}; do
  ponto_psql -c "set teste.uid='00000000-0000-4000-8000-000000000001';set role authenticated;select ponto_registrar('00000000-0000-4000-8000-000000000009'),ponto_registrar(gen_random_uuid())" >/dev/null &
  pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
test "$(ponto_psql -c 'select count(*),min(nsr),max(nsr),count(distinct chave) from ponto_rep_teste.arp')" = '17|1|17|17'
echo "16 sessões, 32 tentativas, 17 chaves distintas e 17 registros consecutivos"

# Um evento administrativo usa o próximo NSR, mas não faz parte da cadeia das marcações.
ponto_psql >/dev/null <<'SQL'
set teste.uid='00000000-0000-4000-8000-000000000001';
set role authenticated;
select ponto_salvar('config','{"empresa":"Empregador de teste"}');
select ponto_registrar(gen_random_uuid());
SQL
# A origem está sem escritores. Reproduz o modo de leitura usado pelo backup.sh.
origem=$({ echo 'begin isolation level repeatable read read only;'; cat "$verificacao"; echo 'commit;'; } | ponto_psql)
grep -Eq '^ponto nsr e cadeia\|19\|1\|19\|18\|[0-9a-f]{64}$' <<<"$origem"
grep -Eq '^ponto interno nsr e cadeia\|2\|1\|2\|2\|[0-9a-f]{64}$' <<<"$origem"
grep -Fxq 'ponto proteções|1|1|4|2' <<<"$origem"

# Mesmo contêiner, outra base. A extensão é provisionada antes da restauração, como no WSL.
docker exec "$box" createdb -U postgres ponto_restaurado
ponto_psql -d ponto_restaurado -c 'create schema extensions; create extension pgcrypto schema extensions; grant usage on schema extensions to public;'
docker exec "$box" pg_dump -U postgres -Fc -N extensions --exclude-extension='*' postgres |
  docker exec -i "$box" pg_restore -U postgres --exit-on-error -d ponto_restaurado
restaurado=$(ponto_psql -1 -d ponto_restaurado -f - < "$verificacao")
test "$origem" = "$restaurado"
echo 'Restauração conferida com 2 NSRs internos e 19 NSRs no piloto, 18 marcações, 1 evento administrativo, cadeia SHA-256, RLS e gatilhos.'

# Falhas simuladas somente na cópia descartável. A transação é desfeita, inclusive em caso de falso positivo.
function ponto_recusar_falha() {
  local sql="$1" erro="$2" resultado
  if resultado=$({ echo 'begin;'; echo "$sql"; cat "$verificacao"; echo 'rollback;'; } | ponto_psql -d ponto_restaurado 2>&1); then
    echo "Falha não detectada: $erro" >&2
    exit 1
  fi
  grep -Fq "$erro" <<<"$resultado"
}
ponto_recusar_falha "insert into ponto_rep_teste.arp select estabelecimento,21,2,instante,autor,autor_cpf,perfil,gen_random_uuid(),dados from ponto_rep_teste.arp where nsr=18;" 'quebra de sequência de NSR'
ponto_recusar_falha "insert into ponto_rep_teste.arp select estabelecimento,20,7,instante,autor,autor_cpf,perfil,gen_random_uuid(),dados||jsonb_build_object('nsr',20,'hash',repeat('0',64)) from ponto_rep_teste.arp where nsr=19;" 'cadeia de hashes inválida'
test "$(ponto_psql -1 -d ponto_restaurado -f - < "$verificacao")" = "$origem"
echo 'Falhas rejeitadas: lacuna de NSR e hash inválido. Cópia íntegra após rollback.'
