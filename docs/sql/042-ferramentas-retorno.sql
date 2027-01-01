-- Se a 049 (foto) estiver aplicada, rode antes 049-foto-ferramenta-retorno.sql.
-- Desfaz a 042. APAGA o cadastro e o histórico de ferramentas: exporte antes se já houver registros.
drop function public.pcm_accept_tool(bigint);
drop function public.pcm_move_tool(uuid, text, uuid, uuid, text, text);
drop function public.pcm_save_tool(uuid, text, text, text, date, boolean);
drop table public.tool_movements;
drop table public.tools;
drop function pcm_private.tool_history_guard();
