# CryptoWatch — Pipeline CI/CD DevSecOps

**Module :** DevSecOps — Master DevOps et Cloud Computing (FPL Larache)  
**Groupe :** GR 5 (Azzeddine Salmoun, Wail Chairi Mahjor, Toufik Kharkhour)  
**Workflow :** `.github/workflows/devsecops-pipeline.yml`  
**Dépendances continues :** `.github/dependabot.yml`

---

## 1. Vue d'ensemble

Le pipeline `CryptoWatch DevSecOps Pipeline` regroupe les contrôles de sécurité des différents chapitres du module dans une chaîne automatisée avec **Security Gates** bloquantes. L'image Docker n'est construite, testée dynamiquement puis publiée sur Docker Hub que si l'ensemble des vérifications précédentes réussissent.

```text
  push / pull_request (main, develop) ou workflow_dispatch
                            │
      ┌─────────────────────┼─────────────────────┬──────────────────┐
      ▼                     ▼                     ▼                  ▼
1. build-quality    2a. sast-sonarqube    2b. sast-semgrep       3. sca
(ESLint, tsc,       (SonarQube Docker     (Semgrep --error       (npm audit +
 next build)         + Security Gate)      sévérité ERROR)        Trivy fs vuln)
      └─────────────────────┴─────────────────────┴──────────────────┘
                                      │
                                      ▼
                            4. image-scan
                 (Docker build + Trivy image/config/secret
                  + Security Gate HIGH/CRITICAL)
                                      │
                                      ▼
                                5. dast
                 (MongoDB + CryptoWatch éphémères +
                  OWASP ZAP Baseline / Full optionnel)
                                      │
                                      ▼
                    6. publish (push sur main uniquement)
                 (Docker Hub : <sha> et latest)
```

> Le monitoring continu de l'environnement d'exécution (Chapitre 6 — Wazuh SIEM/XDR) tourne en dehors de la CI, directement sur l'infrastructure cible (voir [README.md](../README.md)).

---

## 2. Correspondance avec les chapitres du module

| Étape du pipeline | Job GitHub Actions | Chapitre / Thème | Outils utilisés |
|---|---|---|---|
| Qualité & Build | `build-quality` | Développement sécurisé | Node.js 22, ESLint, TypeScript (`tsc --noEmit`), Next.js build |
| Analyse statique (SAST) | `sast-sonarqube` | Chapitre 2 — Sécurité du Code Source | SonarQube Community (Docker) + `sonarsource/sonar-scanner-cli` |
| Analyse statique (SAST) | `sast-semgrep` | Chapitre 2 — Sécurité du Code Source | Semgrep (`--config auto --severity ERROR --error`) |
| Analyse des dépendances (SCA) | `sca` + `dependabot.yml` | Chapitre 3 — Sécurité des Dépendances | `npm audit`, Trivy (`fs --scanners vuln`), GitHub Dependabot |
| Sécurité des conteneurs | `image-scan` | Chapitre 5 — Sécurité des Conteneurs | Docker + Trivy (`image vuln,secret` & `fs misconfig,secret`) |
| Tests dynamiques (DAST) | `dast` | Chapitre 4 — Tests Dynamiques | OWASP ZAP (`zap-baseline.py` et `zap-full-scan.py` optionnel) |
| Livraison sécurisée | `publish` | Chapitre 8 — Pipeline CI/CD Sécurisé | Docker Hub (`<sha>` + `latest`), uniquement sur `main` |

---

## 3. Règles des Security Gates

Chaque étape agit comme un portail de contrôle (*Shift Left*) :

1. **Qualité & compilation (`build-quality`)** : échec bloquant en cas d'erreur ESLint, TypeScript ou Next.js build.
2. **SAST SonarQube (`sast-sonarqube`)** : démarrage d'une instance `sonarqube:community` éphémère sur un réseau Docker isolé (`sonar-net`), création d'une Quality Gate sécurité (`DevSecOps Security Gate` : échec bloquant si `vulnerabilities > 0`), analyse via `sonarsource/sonar-scanner-cli` avec `-Dsonar.qualitygate.wait=true` et archivage des rapports JSON (`sonarqube-report`).
3. **SAST Semgrep (`sast-semgrep`)** : échec bloquant (`--error`) dès qu'une règle de sévérité `ERROR` est déclenchée. Le rapport JSON (`semgrep-report.json`) est archivé en artifact 14 jours.
4. **SCA (`sca`)** : échec bloquant si `npm audit --audit-level=high` ou Trivy détecte une vulnérabilité `HIGH` ou `CRITICAL` dans les dépendances (`package-lock.json`).
5. **Conteneur & IaC (`image-scan`)** : double scan Trivy :
   - Scan de l'image Docker (`vuln,secret`, sévérités `HIGH,CRITICAL`).
   - Scan du dépôt et du `Dockerfile` (`misconfig,secret`, sévérités `HIGH,CRITICAL`).
   - Le step `Security gate (HIGH / CRITICAL)` bloque le passage au DAST et à la publication si l'un des deux scans échoue.
6. **DAST (`dast`)** : l'image validée est chargée depuis l'artifact, démarrée sur un réseau Docker isolé (`zap-net`) avec un MongoDB temporaire, puis analysée par OWASP ZAP :
   - **Automatique** : scan passif (`zap-baseline.py`) sur chaque push/PR.
   - **Manuel (`workflow_dispatch`)** : scan actif complet (`zap-full-scan.py`) activable via l'option `run_active_scan=true` uniquement sur le conteneur éphémère de CI.
   - Les rapports HTML, JSON et Markdown sont téléversés dans l'artifact `zap-dast-reports`.
7. **Publication (`publish`)** : exécutée uniquement sur un `push` sur `main` après succès de **tous** les jobs précédents.

---

## 4. Déclencheurs et concurrence

- **Push** : branches `main` et `develop`.
- **Pull Request** : ciblant `main` ou `develop`.
- **Manuel** : `workflow_dispatch` avec entrée booléenne `run_active_scan` (défaut : `false`).
- **Concurrence** : `cancel-in-progress: true` par branche (`devsecops-${{ github.ref }}`) pour éviter l'empilement de runs obsolètes.
- **Permissions** : principe du moindre privilège (`contents: read`).

---

## 5. Secrets GitHub Actions requis

Configurer les secrets suivants dans **Settings → Secrets and variables → Actions** :

| Secret | Job concerné | Rôle |
|---|---|---|
| `DOCKERHUB_USERNAME` | `publish` | Identifiant Docker Hub pour le tag et le push de l'image |
| `DOCKERHUB_TOKEN` | `publish` | Access Token Docker Hub (privilèges minimum push sur le dépôt) |

> L'étape `sast-sonarqube` génère automatiquement un jeton éphémère dans son conteneur SonarQube isolé, sans nécessiter de secret externe ni de runner self-hosted.

---

## 6. Maintenance continue des dépendances (Dependabot)

Le fichier `.github/dependabot.yml` automatise la veille sur trois écosystèmes :

- **`npm`** (`/`) : vérification hebdomadaire chaque jeudi à 19h00 (`Africa/Casablanca`), limitée à 5 PR ouvertes simultanément.
- **`github-actions`** (`/`) : mise à jour hebdomadaire des actions utilisées dans les workflows.
- **`docker`** (`/`) : surveillance hebdomadaire de l'image de base dans le `Dockerfile`.

Les Pull Requests générées par Dependabot passent automatiquement par l'ensemble du pipeline DevSecOps avant toute fusion dans `main`.
