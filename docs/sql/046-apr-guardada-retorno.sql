-- Desfaz a 046. APAGA as APRs guardadas: baixe os PDFs antes.
drop function public.pcm_save_apr(jsonb);
drop table public.safety_documents;
drop function pcm_private.safety_document_guard();
