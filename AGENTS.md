# AGENTS.md — Ghid pentru Agenți AI & Contribuitori (ZonaFilme)

Acest fișier descrie arhitectura, convențiile de cod, regulile obligatorii de securitate și comenzile de verificare pentru proiectul **ZonaFilme** ([https://zonafilme.com](https://zonafilme.com)).

## 1. Prezentare generală

**ZonaFilme** este o aplicație web open-source (Next.js 15 App Router standalone + React 19 + TypeScript + Tailwind CSS v4 + Firebase Auth/Firestore + hls.js) pentru organizarea unui catalog de filme pe categorii cu metadate TMDB, pagini SSR indexabile (`/film/[slug]`) și panou de administrare securizat.

## 2. Reguli obligatorii de securitate & igienă

1. **Zero secrete în Git:**
   - Nu comite niciodată `.env`, `.env.local`, `firebase-applet-config.json`, `ecosystem.config.*`, `*service-account*.json`, chei private (`*.pem`, `*.key`), backup-uri (`*.bak*`) sau arhive (`.zip`, `.tar.gz`).
   - Folosește exclusiv variabile de mediu documentate în `.env.example` și șablonul `firebase-applet-config.example.json`.
   - Nu hardcoda adrese de email personale, chei `AIza...`, token-uri JWT/TMDB sau IP-uri reale în codul sursă.
2. **Protecție API server-side (`lib/serverAuth.ts`):**
   - Rutele administrative/sensibile (`/api/admin/*`, `/api/tmdb`) trebuie protejate cu `requireAdminOrSecret` (Firebase ID Token verificat server-side + rol admin, sau header `x-admin-secret` comparat cu `crypto.timingSafeEqual` față de `process.env.ADMIN_API_SECRET`) și rate limiting.
   - Endpoint-ul `/api/hls-proxy` trebuie să păstreze validarea strictă anti-SSRF (DNS lookup + blocare IP-uri private/loopback/link-local + revalidare redirecționări) și rate limiting activ.
3. **Reguli Firestore (`firestore.rules`):**
   - Păstrează modelul `default-deny`, autorizarea prin `/admins/{uid}` (fără email personal hardcodat) și rulează `npm run lint` (include `@firebase/eslint-plugin-security-rules`) după orice modificare.

## 3. Comenzi obligatorii de verificare

```bash
npm install
npm run typecheck   # tsc --noEmit (0 erori)
npm run lint        # eslint . (0 erori)
npm run build       # next build (standalone)
```

## 4. Rute publice de indexare & SEO

- `/robots.txt` — permisiuni explicite pentru crawlere de căutare și sisteme AI (`Googlebot`, `Google-Extended`, `Bingbot`, `OAI-SearchBot`, `ChatGPT-User`, `GPTBot`, `PerplexityBot`, `ClaudeBot`, `Applebot-Extended`)
- `/llms.txt` — index dinamic live pentru agenți AI
- `/sitemap.xml` — sitemap dinamic XML cu paginile publice și fișele `/film/[slug]`
- `/rss.xml` — flux RSS 2.0 cu ultimele filme publicate
- `node scripts/indexnow-ping.mjs` — notificare rapidă IndexNow
