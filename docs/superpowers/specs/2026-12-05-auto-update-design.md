# Auto-update în aplicație (0.10.0)

## Intent
Utilizatorul nu trebuie să caute installer-ul pe GitHub. Din badge sau din Setări apasă o dată „Descarcă și instalează"; aplicația descarcă, verifică semnătura, instalează și se relansează.

## Goals
- Windows și macOS: un click pentru descărcare + instalare + relansare, cu progres vizibil.
- Verificarea versiunii nu mai consumă cota GitHub API: se citește un `latest.json` static din `releases/latest/download`.
- Integritatea artefactelor verificată prin semnătură (obligatoriu în Tauri v2).
- Fără regresii în fluxul existent: badge în sidebar, verificare o dată per sesiune, „Verifică acum" manual.

## Non-goals
- Update silent fără confirmarea utilizatorului.
- Canale beta, rollback, delta updates, update la Linux/Android/iOS.
- Auto-update din build-uri de dezvoltare.

## Constraints
- Tauri 2.12.7; updater-ul cere semnătură, nu poate fi dezactivată.
- Windows: updater-ul folosește artefactul NSIS (`*-setup.nsis.zip`), nu MSI.
- macOS: artefact `.app.tar.gz`; aplicația trebuie să ruleze dintr-o locație scriibilă (nu din DMG montat).
- Cheia privată pierdută = niciun update viitor pentru cei deja instalați. Se ține în afara repo-ului, cu backup.
- Build-ul Windows se face pe mașina Windows; acolo trebuie copiată cheia și setat `TAURI_SIGNING_PRIVATE_KEY`.
- Cine are 0.9.1 trebuie să instaleze manual încă o dată (0.10.0), apoi primește tot restul automat.

## Approaches
A. Plugin oficial `tauri-plugin-updater` + dialog propriu. Semnătură verificată, progres și relansare native. **Ales.**
B. Descărcare custom cu `fetch` + lansare installer. Respinse: fără verificare de integritate, SmartScreen pe Windows, montare DMG pe macOS.
C. Badge care duce direct la fișierul de instalat. Respinsă: rămâne instalare manuală.

## Design

### Dependențe
- Rust: `tauri-plugin-updater = "2"`, `tauri-plugin-process = "2"`, înregistrate în `src-tauri/src/lib.rs` lângă `dialog`/`opener`.
- JS: `@tauri-apps/plugin-updater`, `@tauri-apps/plugin-process`.
- Capabilities (`src-tauri/capabilities/default.json`): `updater:default`, `process:allow-restart`.

### Configurare
- `src-tauri/tauri.conf.json`, `bundle`: `"createUpdaterArtifacts": true`.
- `plugins.updater`: `pubkey` (din cheia generată) + `endpoints: ["https://github.com/alextanase24/wedding-tracker/releases/latest/download/latest.json"]`.
- CSP: se elimină `https://api.github.com` din `connect-src` în ambele chei (`csp` și `devCsp`); `raw.githubusercontent.com` rămâne pentru proba de conectivitate. Regula din `AGENTS.md` („Rețea și update") se actualizează în același commit: verificarea folosește `releases/latest/download/latest.json`, nu `api.github.com`.
- `app-info.ts`: dispare `LATEST_RELEASE_URL`; rămân `REPO_SLUG` și `UpdateInfo`.

### Serviciu
`update.service.ts` păstrează contractul public (`available`, `lastCheckAt`, `lastError`, `check(force)`), dar sursa devine pluginul:
- `check(force)`: fără `force` și în dev mode sau în browser (fără Tauri) → `false`, fără rețea. Altfel un singur `check()` din plugin per sesiune (`inFlight` + `fetchedOnce`), `force` reface verificarea.
- `UpdateInfo { version, notes }`; `url` dispare, linkul către GitHub nu mai e necesar.
- Coduri de eroare: `network`, `timeout`, `http`, `install`. `ratelimit` dispare (endpoint static, fără cotă).
- Metodă nouă `install(onProgress)`: `update.downloadAndInstall(cb)`, mapare `DownloadEvent` (Started/Progress/Finished) în procent, apoi `relaunch()` din plugin-process. Erorile de instalare devin `install` și se afișează în dialog; nu se reîncearcă automat.

### UI
- Badge-ul din sidebar rămâne identic vizual; click-ul nu mai deschide browserul, ci un dialog.
- Dialog nou `update-dialog` (standalone, stilizat cu tokenii existenți): versiunea nouă, notele din `latest.json`, buton „Descarcă și instalează", bară de progres (procent când `contentLength` există, altfel indeterminată cu bytes descărcați), mesaj de eroare, buton „Mai târziu". Relansarea se face după ce `downloadAndInstall()` se rezolvă; `DownloadEvent.Finished` marchează doar terminarea descărcării, nu instalarea, deci nu se relansează acolo.
- Setări → Conexiune: păstrează „Verifică acum" și motivul erorii; când există update, butonul „Descarcă și instalează" deschide același dialog.
- i18n ro/en: chei noi pentru dialog, eliminare `updateError.ratelimit`, păstrare paritate.

### Pipeline de release
- Versiune: `bun run increment-version all minor` → `package.json` 0.10.0 și `src-tauri/Cargo.toml` 0.10.0 (Rust modificat).
- Semnare: `TAURI_SIGNING_PRIVATE_KEY` (+ `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` dacă are parolă) în env la `bun run installer`, pe ambele mașini. Chei generate o dată: `bunx tauri signer generate -w ~/.tauri/wedding-tracker.key`; public key în config, private key cu backup offline, niciodată în repo.
- `scripts/release.ts`:
  - `EXCLUDED` doar `\.blockmap$` — `.sig` și `.zip` trebuie urcate.
  - Globs: Windows `**/*.{msi,exe,zip,sig}`, macOS `**/*.{dmg,tar.gz,sig}`.
  - Filtrul de versiune (`name.includes('_'+version+'_')`) se aplică doar fișierelor care au versiunea în nume (DMG, MSI, setup). `.app.tar.gz`, fișierele `.sig` și `latest.json` sunt exceptate, altfel artefactele macOS nu sunt niciodată găsite.
  - `latest.json`: `version` fără prefix `v`, `notes` din corpul release-ului (sau gol), `pub_date` în RFC 3339, `platforms` cu `signature` = conținutul fișierului `.sig` și `url` = asset-ul de update. Pentru `windows-x86_64` semnătura și URL-ul vin din `*-setup.nsis.zip`, nu din `*.msi.zip`.
  - Ordine: `gh release create --draft` (sau `gh release download <tag> -p latest.json` dacă release-ul există deja, ca să păstrezi platforma cealaltă și să îmbini `platforms`) → upload artefacte → upload `latest.json` cu `--clobber` → `gh release edit --draft=false`.
  - Doar `darwin-aarch64` e construit azi; Mac-urile Intel nu primesc update până nu există un build `darwin-x86_64` cu intrare proprie în `latest.json`.

### Testare
- `update.service.spec.ts`: mock pentru plugin — dev mode fără rețea, o verificare per sesiune, `force`, mapare erori, progres 0→100, `relaunch` apelat după instalare.
- `update-dialog` spec: buton dezactivat cât timp descarcă, procent afișat, eroare afișată, „Mai târziu" închide.
- Se elimină cazul `ratelimit` din `settings-connection.spec.ts` și `update.service.spec.ts`; se adaugă maparea `install`.
- Verificare manuală obligatorie: pe Windows 0.10.0 publicat → apare dialogul → instalare → relansare pe 0.10.1.

### Riscuri
- Cheie publică greșită → instalarea eșuează la runtime; se prinde doar la testul manual de mai sus.
- macOS fără semnătură Apple: Gatekeeper poate cere confirmare la prima rulare după update.
- `createUpdaterArtifacts` mărește timpul de build și dimensiunea artefactelor.
- `contentLength` poate lipsi la descărcare, deci progresul trebuie să aibă fallback indeterminat; un procent inventat arată ca un update blocat.
