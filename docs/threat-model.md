# CryptoWatch — Threat Modeling (STRIDE / DREAD) & Analyse de la Surface d'Attaque

**Module :** DevSecOps — Chapitre 1 : Introduction au DevSecOps & SSDLC  
**Groupe :** GR 5 (Azzeddine Salmoun, Wail Chairi Mahjor, Toufik Kharkhour)  
**Application :** CryptoWatch (Next.js App Router, NextAuth JWT, MongoDB/Mongoose, API CoinGecko, Nodemailer)

---

## 1. Diagramme de Flux de Données (DFD) et Frontières de Confiance

```text
  [ Entité Externe ]
  Utilisateur (Navigateur)
          │  HTTPS / HTTP (cookies JWT, requêtes UI & API)
  ════════╪══════════════════ Frontière de confiance 1 (Internet / Client) ══
          ▼
  +---------------------------------------------------------------+
  |  Processus : Application CryptoWatch (Next.js 16 — Port 3000) |
  |  - Pages publiques (/, /login, /register)                     |
  |  - Middleware NextAuth (/dashboard/*)                         |
  |  - Routes API (/api/auth/*, /api/crypto/*, /api/watchlist,    |
  |                /api/alerts, /api/alerts/check, /api/profile)  |
  +----------+-----------------------+-----------------------+----+
             │                       │                       │
  ═══════════╪══════ Frontière 2 ════╪══════ Frontière 3 ════╪═══════
             ▼                       ▼                       ▼
     +---------------+       +---------------+       +---------------+
     |  Data Store   |       | Service Tiers |       | Service Tiers |
     |   MongoDB 7   |       | API CoinGecko |       | Serveur SMTP  |
     | (users,       |       | (prix marché) |       | (alertes      |
     |  watchlists,  |       |  HTTPS/REST   |       |  e-mail)      |
     |  alerts)      |       +---------------+       +---------------+
     +---------------+
```

### Inventaire des actifs critiques
- **Comptes utilisateurs** : identifiants, adresses e-mail, mots de passe hachés (`bcrypt`).
- **Jetons de session JWT** : signés avec `NEXTAUTH_SECRET`, transmis via cookie `HttpOnly`.
- **Secrets applicatifs** : `MONGODB_URI`, `NEXTAUTH_SECRET`, `CRON_SECRET`, `COINGECKO_API_KEY`, identifiants SMTP.
- **Données métier** : watchlists personnelles et règles d'alertes de prix par utilisateur.

---

## 2. Analyse STRIDE des composants CryptoWatch

| Catégorie STRIDE | Composant ciblé | Scénario de menace identifié | Impact | Contre-mesures en place / planifiées |
|---|---|---|---|---|
| **Spoofing** *(Usurpation d'identité)* | API Auth & JWT (`/api/auth/*`, `middleware.ts`) | Forgeage ou vol d'un token JWT ; appel non autorisé de `/api/alerts/check` sans secret cron. | Accès au tableau de bord et aux alertes d'un autre utilisateur. | Signature JWT via `NEXTAUTH_SECRET`, expiration de session réduite (`8h`), cookies `HttpOnly` + `SameSite=Lax` (+ `Secure` en HTTPS), hachage `bcrypt`, protection de `/api/alerts/check` par `CRON_SECRET`. |
| **Tampering** *(Altération)* | Routes API (`/api/watchlist`, `/api/alerts`, `/api/profile`) & Image Docker | Injection NoSQL ou modification de champs non autorisés ; altération d'une image de base ou d'une dépendance (supply chain). | Corruption des données MongoDB ou exécution de code malveillant. | Validation des entrées et schémas Mongoose, scan SCA (`npm audit`, Trivy, Dependabot), scan d'image Docker Trivy avec Security Gate `HIGH/CRITICAL`. |
| **Repudiation** *(Répudiation)* | Système hôte, authentification et opérations privilégiées | Un utilisateur ou attaquant nie une tentative d'accès, une commande privilégiée ou une modification de fichier critique. | Impossibilité d'enquêter sur un incident de sécurité. | Supervision SIEM/XDR Wazuh : collecte centralisée des logs SSH (`5710`), `sudo` (`5402`) et File Integrity Monitoring (`554`/`550`) avec empreintes SHA-256 et horodatage. |
| **Information Disclosure** *(Divulgation d'information)* | Réponses HTTP, erreurs serveur, dépôt Git | Fuite de la bannière serveur (`X-Powered-By`), détournement via clickjacking/MIME sniffing, ou commit accidentel de secrets `.env`. | Facilite la reconnaissance, le phishing ou la compromission de la base de données. | `poweredByHeader: false`, en-têtes HTTP de sécurité (`CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, `CORP`), `.env.local` ignoré par Git, scan de secrets Trivy en CI. |
| **Denial of Service** *(Déni de service)* | API `/api/crypto/*` et conteneur applicatif | Saturation des routes proxy CoinGecko (erreur HTTP 429) ou consommation excessive de CPU/RAM par un conteneur. | Indisponibilité du tableau de bord et blocage des alertes. | Mise en cache Next.js (`revalidate: 60s`), timeouts (`10s`) et backoff exponentiel sur CoinGecko (`lib/coingecko.ts`), isolation par conteneurs. |
| **Elevation of Privilege** *(Élévation de privilèges)* | Conteneur Docker & Routes protégées | Évasion de conteneur si exécuté en `root`, ou accès BOLA aux watchlists/alertes d'un autre utilisateur. | Prise de contrôle de l'hôte ou lecture/suppression des données d'autres comptes. | Exécution non-root (`USER node` dans le `Dockerfile`), suppression de `npm`/`npx` de l'image finale, `no-new-privileges:true` dans `docker-compose.yml`, filtrage systématique par `session.user.userId` côté serveur. |

---

## 3. Évaluation et Priorisation des Risques (DREAD)

Formule appliquée : $\text{Score DREAD} = (D + R + E + A + D) / 5$  
Échelle : `0–3.3` = Faible | `3.4–6.6` = Moyen | `6.7–10` = Élevé

| Menace identifiée | Damage | Reproducibility | Exploitability | Affected Users | Discoverability | Score DREAD | Niveau | Statut de remédiation |
|---|---:|---:|---:|---:|---:|---:|---|---|
| Dépendance npm/OS avec CVE critique (supply chain) | 9 | 8 | 7 | 10 | 8 | **8.4** | Élevé | Traité — `npm audit` + Trivy SCA + Dependabot + Security Gate CI |
| Fuite de secrets (`MONGODB_URI`, `NEXTAUTH_SECRET`) dans Git ou image | 10 | 10 | 8 | 10 | 7 | **9.0** | Élevé | Traité — `.gitignore`, scan secrets Trivy (dépôt & image) |
| Exécution du conteneur applicatif en `root` | 9 | 7 | 5 | 10 | 6 | **7.4** | Élevé | Traité — `USER node` + `no-new-privileges:true` + scan Trivy misconfig |
| Absence d'en-têtes HTTP de sécurité (`CSP`, `X-Frame-Options`, `nosniff`, `X-Powered-By`) | 6 | 10 | 7 | 9 | 10 | **8.4** | Élevé | Traité — en-têtes durcis dans `next.config.ts`, vérifiés par OWASP ZAP |
| Session JWT à durée excessive (30 jours par défaut) | 7 | 6 | 5 | 6 | 5 | **5.8** | Moyen | Traité — `maxAge` ramené à 8h dans `lib/auth.ts` |
| Saturation des appels CoinGecko (DoS / rate-limit 429) | 5 | 8 | 7 | 8 | 7 | **7.0** | Élevé | Atténué — cache 60s, timeout 10s et retries bornés dans `lib/coingecko.ts` |

---

## 4. Analyse et Réduction de la Surface d'Attaque

| Composant | Surface initiale | Actions de réduction appliquées | Surface réduite |
|---|---|---|---|
| **Application Web (Next.js)** | En-têtes HTTP par défaut (`X-Powered-By: Next.js`), pas de CSP ni d'anti-clickjacking, JWT valide 30 jours. | En-têtes de sécurité complets dans `next.config.ts`, suppression de `X-Powered-By`, expiration JWT à `8h`, middleware d'authentification sur `/dashboard/*`. | Endpoints exposés durcis, protection contre XSS/clickjacking/MIME sniffing. |
| **Image Docker** | Image avec utilisateur `root` et outils `npm`/`npx` embarqués. | Exécution `USER node`, nettoyage du cache et suppression de `npm`/`npx`, scan Trivy bloquant sur `HIGH`/`CRITICAL`. | Surface binaire et privilèges réduits au strict nécessaire. |
| **Dépendances tierces** | Vulnérabilités directes et transitives dans `node_modules`. | Correction des vulnérabilités `HIGH`/`CRITICAL`, Dependabot hebdomadaire, double contrôle `npm audit` + Trivy en CI. | Zéro vulnérabilité `HIGH`/`CRITICAL` acceptée sur `main`. |
| **Infrastructure & Supervision** | Visibilité limitée sur les accès SSH, commandes `sudo` et intégrité des fichiers. | Déploiement Wazuh (Manager/Indexer/Dashboard) sur `127.0.0.1`, agent `cryptowatch-wsl`, détection SSH/sudo/CVE/FIM. | Détection continue et traçabilité centralisée des incidents. |
