-- Desfaz a 047. APAGA números e revisões registrados: baixe os PDFs antes.
drop function public.pcm_register_inspection(uuid, jsonb);
drop table public.inspection_documents;
drop function pcm_private.inspection_document_guard();
