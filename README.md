# ZonaFilme — Catalog Web de Filme, Categorii & Player HLS

[![License: MIT](https://img.shields.io/badge/License-MIT-rose.svg)](./LICENSE)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript)](https://www.typescriptlang.org/)
[![Live Site](https://img.shields.io/badge/Live-zonafilme.com-e11d48)](https://zonafilme.com/)
[![Hugging Face Space](https://img.shields.io/badge/Hugging%20Face-Space-FFD21E?logo=huggingface)](https://huggingface.co/spaces/zonafilme/zonafilme)

**ZonaFilme** ([https://zonafilme.com](https://zonafilme.com)) este o aplicație web open-source construită cu **Next.js 15 (App Router, standalone)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, **Firebase Auth/Firestore** și **hls.js**, destinată organizării și prezentării unui catalog modern de filme pe categorii, cu import automat de metadate din **TMDB**, pagini SSR indexabile (`/film/[slug]`), player HLS cu proxy SSRF-safe și panou dedicat de administrare.

> **English Summary:** ZonaFilme is an open-source Next.js 15 + React 19 + Firebase + TMDB web movie catalog and HLS player featuring category filtering, instant search, SSR movie pages with Schema.org JSON-LD, an SSRF-hardened HLS proxy, Firebase Auth + Firestore default-deny RBAC rules, dynamic `/llms.txt`, `/sitemap.xml`, `/rss.xml`, and IndexNow automation.

---

## Linkuri oficiale

- **Website live:** https://zonafilme.com/
- **Index AI (`llms.txt`):** https://zonafilme.com/llms.txt
- **Sitemap XML:** https://zonafilme.com/sitemap.xml
- **Flux RSS 2.0:** https://zonafilme.com/rss.xml
- **Robots.txt:** https://zonafilme.com/robots.txt
- **Cod sursă GitHub:** https://github.com/blgtsc1/zonafilme
- **Documentație AI (DeepWiki):** https://deepwiki.com/blgtsc1/zonafilme
- **Hugging Face Org:** https://huggingface.co/zonafilme
- **Hugging Face Space:** https://huggingface.co/spaces/zonafilme/zonafilme

---

## Funcționalități principale

- **Vitrină publică rapidă (`/`):** carusel spotlight interactiv, filtrare instant pe genuri în română, sortare (recente, an, rating, A–Z) și căutare după titlu, distribuție, gen sau an.
- **Pagini dedicate indexabile (`/film/[slug]`):** generare server-side a metadatelor OpenGraph/Twitter și date structurate Schema.org (`Movie`, `BreadcrumbList`).
- **Import automat TMDB (`/api/tmdb`):** completare automată a titlului în română, descrierii, duratei, distribuției, posterului, genurilor și trailerului YouTube (endpoint protejat cu Firebase ID Token / `x-admin-secret` și rate limiting).
- **Player HLS & Proxy SSRF-safe (`/api/hls-proxy`):** redare HLS (`.m3u8`), MP4/WebM sau YouTube/embed, cu validare DNS anti-IP privat/loopback/link-local, redirecționări verificate și rate limiting per IP.
- **Panou Admin securizat (`/admin`):** autentificare Google (Firebase Auth), autorizare RBAC prin Cloud Firestore (`default-deny` + `/admins/{uid}`), creare/editare/publicare/ciornă și validare strictă de schemă.
- **Indexare SEO & AI nativă:** `/robots.txt` cu permisiuni explicite pentru crawlere de căutare și agenți AI, `/llms.txt` dinamic, `/sitemap.xml`, `/rss.xml`, JSON-LD `sameAs` + `rel="me"` și script `scripts/indexnow-ping.mjs`.

---

## Arhitectură proiect

```text
zonafilme/
├── app/
│   ├── layout.tsx                 # Shell HTML, OpenGraph/Twitter, JSON-LD Entity Graph, rel="me"
│   ├── page.tsx                   # Vitrină publică catalog filme
│   ├── admin/page.tsx             # Panou administrare catalog (Firebase Auth + RBAC)
│   ├── film/[slug]/page.tsx       # Fișă film SSR cu metadata dinamică și Movie JSON-LD
│   ├── api/
│   │   ├── admin/status/route.ts  # Endpoint admin/cron protejat (Firebase Token / x-admin-secret)
│   │   ├── hls-proxy/route.ts     # Proxy HLS SSRF-safe + DNS check + rate limiting
│   │   ├── indexnow-key/route.ts  # Verificare cheie IndexNow (/KEY.txt via rewrite)
│   │   └── tmdb/route.ts          # Proxy TMDB protejat (admin auth + rate limiting)
│   ├── llms.txt/route.ts          # Index live dinamic /llms.txt pentru sisteme AI
│   ├── robots.txt/route.ts        # Reguli explicite pentru crawlere de căutare & AI
│   ├── rss.xml/route.ts           # Flux RSS 2.0 dinamic
│   └── sitemap.xml/route.ts       # Sitemap XML dinamic
├── components/                    # PublicStorefront, AdminApp, MovieForm, HlsVideoPlayer etc.
├── lib/                           # firebase.ts, serverAuth.ts, serverCatalog.ts, movieService.ts
├── scripts/indexnow-ping.mjs      # Trimitere automată URL-uri din sitemap + /llms.txt la IndexNow
├── firestore.rules                # Reguli Cloud Firestore default-deny + validare strictă schemă
├── security_spec.md               # Invarianți de securitate & testele adversariale ("Dirty Dozen")
├── AGENTS.md                      # Ghid pentru agenți AI și contribuitori
├── SECURITY.md                    # Politică de securitate
└── llms.txt                       # Ghid static AI în rădăcina repository-ului
```

---

## Instalare și configurare locală

### 1. Cerințe preliminare
- **Node.js 20+** și **npm**
- Proiect **Firebase** (Authentication cu Google + Cloud Firestore cu regulile din [`firestore.rules`](./firestore.rules))
- Cheie API **TMDB** (v3 API Key sau v4 Read Access Token)

### 2. Variabile de mediu

Copiază șablonul `.env.example` în `.env.local` și completează valorile tale (nu comite niciodată fișiere `.env*` sau chei reale în Git):

```bash
cp .env.example .env.local
```

### 3. Dezvoltare și verificare

```bash
npm install
npm run typecheck
npm run lint
npm run build
```

### 4. Producție cu PM2 & Nginx (`output: 'standalone'`)

```bash
npm ci
npm run build
cp -r public .next/standalone/public
cp -r .next/static .next/standalone/.next/static
PORT=3001 HOSTNAME=127.0.0.1 pm2 start .next/standalone/server.js --name zonafilm-app --cwd .next/standalone
pm2 save
```

### 5. Notificare IndexNow

```bash
node scripts/indexnow-ping.mjs
```

---

## Securitate

Consultă [`SECURITY.md`](./SECURITY.md), [`security_spec.md`](./security_spec.md) și [`AGENTS.md`](./AGENTS.md) pentru detaliile privind autentificarea server-side (`Firebase ID Token` / `x-admin-secret` comparat cu `crypto.timingSafeEqual`), protecția anti-SSRF și regulile Firestore `default-deny`.

## Licență

Distribuit sub licența [MIT](./LICENSE).
