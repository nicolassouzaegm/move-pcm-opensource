-- Desfaz a 044. APAGA as ocorrências registradas: exporte antes se já houver alguma.
drop function public.pcm_close_incident(bigint, text);
drop function public.pcm_report_incident(date, text, text, text, text);
drop table public.safety_incidents;
drop function pcm_private.safety_incident_guard();
