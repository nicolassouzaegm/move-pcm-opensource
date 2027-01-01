# Move PCM

**Maintenance planning and back-office system for elevator and vertical-transport service companies.**
*Sistema de PCM (Planejamento e Controle de Manutenção) e gestão para empresas de elevadores e transporte vertical.*

[English](#english) · [Português](#português) · License: MIT

> All names, documents, phone numbers and amounts in this repository are fictitious.
> The user interface is in Brazilian Portuguese.

---

## English

### Features

| Module | What it does |
|---|---|
| Maintenance / PCM | Clients, equipment, contracts, preventive plans and schedule, corrective visits, installation and dismantling, pending items, indicators, QR labels, offline-capable technician screens |
| Proposals | Technical and commercial proposals with revisions, numbering and PDF output |
| Reports (laudos) | Technical report expiry control and renewal notices |
| PPE and tools (EPI) | Requests, delivery with signature, returns, PPE record PDF, tool custody |
| Finance | Accounts payable and receivable, bank statement reconciliation, boletos, service invoices (NFS-e) |
| Sales (commercial) | Sales pipeline and public-tender radar (PNCP, FIEMG, Cemig, Copasa). Early-stage module, still evolving |
| Time clock | Experimental electronic time-clock pilot. **Not certified** for legal use in Brazil |

### Stack and architecture

```
Browser (React 19 + TypeScript + Vite, PWA)
   │  supabase-js
   ▼
Supabase: Auth · Postgres (RLS + RPC functions) · Storage · Edge Functions (Deno)
   │
   └── optional integrations: Auvo, Banco Inter, NFS-e, public-tender portals
Optional: Cloudflare Worker (AI helper for proposals)
```

Business rules and access control live in the database (row level security and SQL functions), so the browser only ever holds the public key.

| Path | Content |
|---|---|
| `src/` | Web app (`domain/` holds pure business rules) |
| `public/propostas/` | Proposal editor (standalone page embedded in Sales) |
| `supabase/migrations/` | Database schema, generated from `docs/sql/` |
| `supabase/functions/` | Edge Functions |
| `supabase/seed.sql` | Fictitious demo data |
| `docs/sql/` | SQL history used by the automated tests |
| `tests/` | Unit, database (PGlite) and browser smoke tests |
| `cloudflare/`, `registrador/` | Optional AI worker and time-clock registrar |

### Run locally

Requirements: Node.js 22+, Docker (running) and about 5 GB of free disk space.

```bash
git clone <this-repository>
cd move-pcm-opensource
npm install

# 1. Start Supabase locally (applies the schema and the demo data)
npx supabase start

# 2. Configure the web app
cp .env.example .env.local
npx supabase status          # copy the "Publishable" key into VITE_SUPABASE_PUBLISHABLE_KEY

# 3. Run
npm run dev                  # http://localhost:5173
```

Demo logins (local only):

| Role | E-mail | Password |
|---|---|---|
| Manager | `gestor@example.com` | `demo1234` |
| Technician | `tecnico@example.com` | `demo1234` |

Useful commands:

```bash
npx supabase db reset   # recreate the database with fresh demo data
npx supabase stop       # stop the containers
npm test                # automated tests (no Docker needed)
npm run build           # type check and production build
```

Integrations are optional. To enable one, fill its variables in `supabase/functions/.env` (see `.env.example`).

### Deploying to production

Create your own Supabase project, then `npx supabase link` and `npx supabase db push`. **Do not run `seed.sql` in production** (its passwords are public). Create your first manager user yourself and add its row to `public.profiles`.

Before going live, replace the example values:
- company data in `src/OsSheet.tsx` and `public/propostas/index.html`, the technical lead in `src/osData.ts`, and the logo files in `public/`;
- allowed origins (`app.example.com`, `pcm.example.com`...) in `supabase/functions/*/index.ts`;
- the tax ID and city code in `supabase/functions/pcm-nfse/fiscal.ts`;
- `your-project-ref` in the scheduled-job SQL functions (`docs/sql/`, then `node scripts/build-migrations.mjs`).

### Known limitations

- The tender radar's distance filter is measured from Governador Valadares (MG); change `docs/sql/vendas_municipios.sql` for another base city.
- Tax, labor and safety features follow Brazilian rules and must be validated by a qualified professional before use.
- Demo data does not include maintenance history, bank statements or tenders.

---

## Português

### Módulos

- **Manutenção / PCM:** clientes, equipamentos, contratos, planos e programação preventiva, corretivas, montagem e desmontagem, pendências, indicadores, etiquetas QR e telas do técnico com suporte a uso sem internet.
- **Propostas:** propostas técnico-comerciais com revisões, numeração e PDF.
- **Laudos:** controle de vencimento e avisos de renovação.
- **EPIs e ferramentas:** solicitação, entrega com assinatura, devolução, ficha de EPI e cautela de ferramentas.
- **Financeiro:** contas a pagar e a receber, conciliação, boletos e NFS-e.
- **Comercial (em evolução):** funil de vendas e radar de licitações.
- **Ponto (experimental):** piloto **sem certificação** para uso legal.

### Como rodar

Você precisa de Node.js 22+, Docker em execução e cerca de 5 GB livres.

1. `npm install`
2. `npx supabase start` (cria o banco e carrega os dados fictícios)
3. `cp .env.example .env.local` e cole em `VITE_SUPABASE_PUBLISHABLE_KEY` a chave "Publishable" de `npx supabase status`
4. `npm run dev` e abra http://localhost:5173
5. Entre com `gestor@example.com` ou `tecnico@example.com`, senha `demo1234`

Em produção, use o seu próprio projeto Supabase, **não aplique o `seed.sql`** e troque os valores de exemplo listados em *Deploying to production*.

## License / Licença

[MIT](LICENSE). The Barlow font in `public/propostas/fontes/` is distributed under the SIL Open Font License (see `OFL.txt`).
