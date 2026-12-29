# Building a signed MailX Android APK

Native client: `apps/android` (Kotlin/Compose, package `dev.xeroneon.mailx`,
minSdk 26, compile/target 36). Public APK channel (once the first release is
cut): Forgejo `xeroneon/mailx-releases`, Obtainium source
`https://git.xeroneon.dev/xeroneon/mailx-releases`.

**Status: v1.11.0 latest (`android-v1.11.0`, release id 248, asset id 220) —
instant mail caching release.** `mailx-native-v1.11.0.apk`
(8,831,702 bytes, SHA-256
`71c2f9d952601b28d78fe22af3ccb19664d0219443e9aa5f572fcf7baac27238`,
versionCode 11100, 22/22 JVM tests) at
`https://git.xeroneon.dev/xeroneon/mailx-releases/releases/tag/android-v1.11.0`
— cached reader paints immediately with background refresh/thread/mark-read,
detail prefetch after list load, cached-mailbox launch, main-thread cache
writes moved to IO; pairs with server 2.5.0 body prefetch. Source commit
`3a8f2e9`; built from clean detached worktree `~/mailx-v1.11.0-wk`; signing
env sourced with `set -a; source ~/.secrets/xeroneon-mailx-android-signing.env;
set +a`.

v1.10.0 (`android-v1.10.0`, release id 239, asset id 213) — Paper Signal
Carbon dark theme release: `mailx-native-v1.10.0.apk`
(8,831,702 bytes, SHA-256
`36744534b71b3c922fdbc30a2a809874b84f23b097aa925da13a28bfd7d8ea09`,
versionCode 11000, 22/22 JVM tests) at
`https://git.xeroneon.dev/xeroneon/mailx-releases/releases/tag/android-v1.10.0`
— System / Paper (light) / Carbon (dark) appearance picker in Settings,
semantic Paper/Carbon color scheme across auth, connect, inbox, reader,
compose, settings and drawer, dark system bars on Carbon, and full-strength
lime wedge. Source commit `746ce38`; built from clean detached worktree
`~/mailx-v1.10.0-wk`; **source signing env with
`set -a; source ~/.secrets/xeroneon-mailx-android-signing.env; set +a`**.
No mail/API changes (compatible with server 2.4.x).

v1.9.0 (`android-v1.9.0`, release id 232, asset id 207) — Paper Signal UI
release: `mailx-native-v1.9.0.apk` (8,831,698 bytes, SHA-256
`57cb052a79a0ffd021944c453f72936562a445a93106268f5adb18b517e2658f`,
versionCode 10900, 22/22 JVM tests) at
`https://git.xeroneon.dev/xeroneon/mailx-releases/releases/tag/android-v1.9.0`
— every Compose screen reskinned in Paper Signal; Archivo/Anton/Plex Mono
bundled, light system bars. Source commit `4224e45`; built from worktree
`~/mailx-v1.9.0-wk`.

v1.8.0 (`android-v1.8.0`, release id 230, asset id 205) — Paper Signal icon
release (`mailx-native-v1.8.0.apk`, 8,324,910 bytes, SHA-256
`0125359b3dc39ad86ba2a900291887e02438c1948b887c82fafb7f72cc49115b`,
versionCode 10800, 22/22): adaptive/monochrome layers, 24dp status glyph,
Compose `LogoMark`; source `c6cbb36`.

v1.7.1 (`android-v1.7.1`, release id 226, asset id 202) — Space Glow
"Nebula Envelope" launcher/in-app icon. `mailx-native-v1.7.1.apk`
(8,328,674 bytes, SHA-256
`c53b72ac209a3a9e394d8c880b9af03db83be834d36e77a72431ab2825683e63`,
versionCode 10701, 22/22 JVM tests) at
`https://git.xeroneon.dev/xeroneon/mailx-releases/releases/tag/android-v1.7.1`
— new adaptive background/foreground/monochrome icon layers, 24dp status glyph,
matching Compose `LogoMark`; no mail/API changes from v1.7.0 (compatible with
server 2.4.x). Built from clean detached worktree `~/mailx-v1.7.1-wk` at
`0d0051d`; **source signing env with
`set -a; source ~/.secrets/xeroneon-mailx-android-signing.env; set +a`** (file
has no `export` lines, otherwise Gradle produces an unsigned APK).

v1.7.0 (`android-v1.7.0`, release id 193, asset 173) — M10 power features (2FA sign-in + API compatibility):
`mailx-native-v1.7.0.apk` (8,325,574 bytes, SHA-256
`eb4ca687fbbb81b7e7fdd50242e08be8965333af67761154d38feb8fa7addeed`,
versionCode 10700, 22/22 JVM tests) at
`https://git.xeroneon.dev/xeroneon/mailx-releases/releases/tag/android-v1.7.0`
— TOTP/recovery-code login fields, API-compatible with server 2.4.0 (web carries
the full M10 folders/filters/rich/scheduled/passkey/import UI). Built from clean
detached worktree `~/mailx-v1.7.0-wk` at `cc3214d`.
v1.6.0 (release 189, asset 170) M9 reliability & notifications:
`mailx-native-v1.6.0.apk` 8,325,574 bytes, SHA-256
`bd4b8ae7723e706ef891c51b61839eb80ee1e00f7fe9fa64ede2735562ee0e65`,
versionCode 10600 — custom snooze date/time, Return now, offline read cache,
cached offline search (21/21 JVM tests).
v1.5.0 (id 188) M8 production hardening (token scope/expiry, signed-in sessions)
— 8,309,190 bytes, SHA-256
`5a4c4b76c2fea6736111564a522edb79d90278c93c18a3c6990f2146cc6c4196`.
v1.4.0 (id 186) M7 mail completeness (composer attachments, Load more
pagination, template editing, JSON import) — 8,292,806 bytes, SHA-256
`a0273e734d763a239ddaf0784251b8ae9a5a923e5a7fd417f8738dac2546542c`.
v1.3.0 (id 183) M6 extras (snooze dialog, templates picker, API tokens,
export share) — 8,276,422 bytes, SHA-256
`cba16ba21cd29c6ea2f2bd94dd7d5c22cb830128449fd8c898597ea42679142a`.
v1.2.0 (id 182) M5 polish; v1.1.8 (id 179) push registration fix + Settings
screen; v1.1.7 (id 178)
M3-complete/M4 build; v1.1.5 (id 174) star/read/archive/trash actions; v1.1.4 (id 170) Orb-style
list + search; v1.1.3 (167) design refresh; v1.1.2 (165) reader redesign +
Back/autosave; v1.1.1 (162) Drafts; v1.1.0 (161) compose/threads; v1.0.2 fixed
spinner hang; v1.0.1 fixed device-token login; v1.0.0 has the login bug — do
not install. Same signing cert SHA-256
`36a0f083e65faa750209d80985e21c44ce94557b2634b586fda06eac0c738b1d`.
Dependencies for M4: `org.unifiedpush.android:connector:3.0.10` (Kotlin 2.0
metadata), exclude its JVM `tink` and pin `tink-android:1.17.0` to avoid
duplicate classes with security-crypto.
Earlier: v1.1.5 (174, SHA-256 `101a425f...b86cbde665`), v1.0.2 (159, 7,866,226
bytes, SHA-256 `8ff1e0f57663493dc13190422e7e40f93055226c4fc1bc2b5024173725163138`).
Keystore at
`~/.secrets/mailx/mailx.keystore` (PKCS12, alias `mailx`), signing env at
`~/.secrets/xeroneon-mailx-android-signing.env` — back these up; all future
releases must be signed with the same keystore.

## One-time signing setup

Create a MailX keystore (PKCS12 — key password == store password) under
`~/.secrets/mailx/` and an env file `~/.secrets/xeroneon-mailx-android-signing.env`
(mode 0600, never committed) exporting:

```
MAILX_KEYSTORE_PATH=...
MAILX_KEYSTORE_PASSWORD=...
MAILX_KEY_ALIAS=mailx
MAILX_KEY_PASSWORD=...
```

`apps/android/app/build.gradle.kts` reads those four env vars (or matching
`-PsigningStoreFile=...` etc. Gradle properties) into the `release`
signingConfig only when all four are present; otherwise the release APK is
left unsigned.

## Local verification (no signing needed)

```bash
cd apps/android
echo "sdk.dir=$HOME/android-sdk" > local.properties   # gitignored
export ANDROID_HOME=$HOME/android-sdk
export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64
flock /tmp/orb-gradle.lock ./gradlew --no-daemon :app:assembleDebug :app:testDebugUnitTest
```

Artifact: `app/build/outputs/apk/debug/app-debug.apk`.

## Release build

Find the next version from the Forgejo releases list (tags `android-v<ver>`,
`versionCode = major*10000 + minor*100 + patch`), e.g. `1.0.0 → 10000`,
`1.1.0 → 10100`. Build from a **clean detached worktree** at the pushed commit:

```bash
git worktree add --detach ~/mailx-v<ver>-wk <sha>
cd ~/mailx-v<ver>-wk/apps/android
echo "sdk.dir=$HOME/android-sdk" > local.properties
set -a; . ~/.secrets/xeroneon-mailx-android-signing.env; set +a
export ANDROID_HOME=$HOME/android-sdk JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64
flock /tmp/orb-gradle.lock ./gradlew --no-daemon :app:assembleRelease \
  :app:testDebugUnitTest -PversionCode=<vc> -PversionName=<ver>
```

Verify before publishing:

- `aapt2 dump badging app/build/outputs/apk/release/app-release.apk` shows the
  new versionCode/versionName, minSdk 26, targetSdk 36, package
  `dev.xeroneon.mailx`.
- `apksigner verify --print-certs` prints the release certificate (record its
  SHA-256 — all future releases must use the same cert).
- Record APK size and SHA-256.
- Unit tests: 0 failures. Scan APK entries with Python `zipfile` for signing
  passwords/PEM markers (0 hits).

## Publish to Forgejo `xeroneon/mailx-releases`

1. Create the release via `POST /api/v1/repos/xeroneon/mailx-releases/releases`
   with `{tag_name:"android-v<ver>", target_commitish:"main", name:"MailX Native v<ver>", body:<notes>, draft:false, prerelease:false}`.
2. Upload the APK: `POST /releases/<id>/assets?name=mailx-native-v<ver>.apk`
   with the APK as a **raw request body** (`Content-Type: application/octet-stream`),
   never multipart.
3. Auth token: the one embedded in the `origin` remote URL (read in-process,
   never print). Forgejo behind Cloudflare rejects Python-urllib's default
   User-Agent with `403 error code: 1010` — use `curl` (or a `curl/8` UA) and
   pass the token in a 0600 curl config file (`-K`), not on argv.
4. Verify **anonymously** (no Authorization header): list releases, download
   the asset URL, confirm identical SHA-256, and run `aapt2`/`apksigner` on
   the downloaded copy. Remove the build worktree afterwards.

Notes:
- `settings.gradle.kts` is thin; `local.properties` and `build/` are gitignored.
- Only one Gradle build at a time on this VM: use `flock /tmp/orb-gradle.lock`.
