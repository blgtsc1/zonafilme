# Politica de Securitate — ZonaFilme

## Versiuni suportate

| Versiune | Suport de securitate |
| -------- | -------------------- |
| 1.x      | Activ                |

## Arhitectură de securitate

1. **Autentificare și autorizare administrativă:**
   - Panoul `/admin` folosește Firebase Authentication (email verificat) și verificare RBAC în Cloud Firestore (`/admins/{uid}`).
   - Rutele API administrative (`/api/admin/*`, `/api/tmdb`) verifică server-side fie un **Firebase ID Token** valid de administrator (`Authorization: Bearer <token>`), fie header-ul `x-admin-secret` comparat în timp constant (`crypto.timingSafeEqual`) cu `process.env.ADMIN_API_SECRET`.
2. **Protecție anti-SSRF pe `/api/hls-proxy`:**
   - Permite exclusiv `http://` și `https://` pe porturi standard (`80`, `443`, `8080`, `8443`).
   - Rezolvă DNS înainte de conectare și blochează adrese IPv4/IPv6 private, loopback (`127.0.0.0/8`, `::1`), CGNAT (`100.64.0.0/10`), link-local / cloud metadata (`169.254.0.0/16`, `fe80::/10`) și multicast.
   - Revalidează destinația la fiecare redirecționare HTTP și aplică rate limiting per IP.
3. **Cloud Firestore (`firestore.rules`):**
   - Model strict `default-deny` (citire publică exclusiv pentru documentele cu `status == 'publicat'`, scriere exclusiv pentru admini cu validare strictă de schemă și limite de dimensiune).
4. **Zero secrete în codul sursă:**
   - Toate cheile API (`TMDB_API_KEY`, `ADMIN_API_SECRET`, `NEXT_PUBLIC_FIREBASE_*`) sunt încărcate exclusiv din variabile de mediu.

## Raportarea unei vulnerabilități

Dacă descoperi o problemă de securitate, deschide un **GitHub Security Advisory** privat în repository-ul [blgtsc1/zonafilme](https://github.com/blgtsc1/zonafilme/security/advisories) fără a publica detalii exploatabile în issue-uri publice.
