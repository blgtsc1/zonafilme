# Ghid de Contribuție — ZonaFilme

Îți mulțumim că dorești să contribui la **ZonaFilme**!

## Pași pentru contribuție

1. Fă fork la repository și creează o ramură dedicată (`feat/...` sau `fix/...`).
2. Configurează `.env.local` pornind de la `.env.example` (nu include niciodată secrete reale în commit).
3. Rulează verificările obligatorii înainte de a deschide un Pull Request:

```bash
npm install
npm run typecheck
npm run lint
npm run build
```

4. Respectă invarianții de securitate descriși în [`AGENTS.md`](./AGENTS.md), [`SECURITY.md`](./SECURITY.md) și [`security_spec.md`](./security_spec.md).
5. Descrie clar modificările și impactul în Pull Request.
