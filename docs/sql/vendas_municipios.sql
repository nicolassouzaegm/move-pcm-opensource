-- Distância de cada cidade do Brasil até Governador Valadares. Rodar depois de vendas.sql, uma parte de cada vez.
-- Fonte: github.com/kelvins/municipios-brasileiros (códigos e coordenadas do IBGE).

-- 1) Baixar a lista.
select net.http_get('https://raw.githubusercontent.com/kelvins/municipios-brasileiros/main/csv/municipios.csv');

-- 2) Alguns segundos depois, gravar. Deve dizer 5570 ou mais.
with linhas as (
  select string_to_array(l, ',') c from net._http_response r, regexp_split_to_table(r.content, E'\r?\n') l
   where r.id=(select max(id) from net._http_response where status_code=200 and content like '%codigo_ibge,nome,latitude%') and l ~ '^\d{7},'
), pontos as (
  select c[1] ibge, radians(c[3]::float8) la, radians(c[4]::float8) lo, radians(-18.8545::float8) la0, radians(-41.9555::float8) lo0 from linhas
), gravadas as (
  insert into vendas_privado.municipios (ibge,uf,km)
  select ibge, ('{"11":"RO","12":"AC","13":"AM","14":"RR","15":"PA","16":"AP","17":"TO","21":"MA","22":"PI","23":"CE","24":"RN","25":"PB","26":"PE","27":"AL","28":"SE","29":"BA","31":"MG","32":"ES","33":"RJ","35":"SP","41":"PR","42":"SC","43":"RS","50":"MS","51":"MT","52":"GO","53":"DF"}'::jsonb)->>left(ibge,2),
         round(6371*2*asin(sqrt(sin((la-la0)/2)^2+cos(la0)*cos(la)*sin((lo-lo0)/2)^2)))
    from pontos on conflict (ibge) do update set uf=excluded.uf, km=excluded.km returning 1
) select count(*) from gravadas;
