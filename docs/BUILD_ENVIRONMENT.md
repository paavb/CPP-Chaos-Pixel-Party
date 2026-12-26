# Buildomgeving installeren

Deze handleiding is voor iedereen die Chaos Pixel Party (CPP) zelf vanaf de broncode wil bouwen. Je hoeft geen
programmeur te zijn. Alle stappen gaan uit van **Debian Linux**; Windows en macOS staan in hoofdstuk 6.

Wil je CPP alleen op je badge zetten? Dan heb je dit niet nodig: gebruik de webflasher met een kant-en-klare
build.

> **Belangrijk:** installeer CPP alleen met de webflasher. Gebruik nooit `idf.py flash`. Dat overschrijft de
> bootloader en de partition table van de Tanmatsu launcher.

Inhoud:

1. [Wat je gaat installeren](#1-wat-je-gaat-installeren)
2. [Werken met de terminal](#2-werken-met-de-terminal)
3. [Installatie op Debian, stap voor stap](#3-installatie-op-debian-stap-voor-stap)
4. [Bouwen en testen](#4-bouwen-en-testen)
5. [Veelvoorkomende fouten](#5-veelvoorkomende-fouten)
6. [Windows en macOS](#6-windows-en-macos)
7. [Controlelijst](#7-controlelijst)

---

## 1. Wat je gaat installeren

Drie woorden die steeds terugkomen:

- **Installeren**: een programma op je computer zetten. Eén keer.
- **Configureren**: een programma eenmalig aanpassen of instellen (hier: de WHY2025-patch).
- **Activeren**: een programma klaarzetten in de terminal waarin je werkt. Elke keer dat je een nieuwe terminal
  opent.

### ESP-IDF v6.0.2

**Wat het is.** ESP-IDF (Espressif IoT Development Framework) is de officiële ontwikkelomgeving van Espressif, de
maker van de ESP32-chips. Het bevat de compiler (die broncode omzet in een programma voor de chip), de
bibliotheken voor Bluetooth en het geheugen, en het programma `idf.py` dat het bouwen aanstuurt.

**Waarom CPP het nodig heeft.** De WHY2025-badge heeft een ESP32-P4-chip. CPP is een app voor die chip en kan
alleen met ESP-IDF gebouwd worden.

**Waarom precies v6.0.2.** De Tanmatsu launcher op de badge en alle WHY2025-apps zijn met ESP-IDF v6.0.2 gebouwd. De
WHY2025-patch (hieronder) is voor deze versie geschreven en de GitHub-build van CPP gebruikt ook v6.0.2. Een andere
versie kan andere bibliotheken hebben, en dan is niet zeker dat de app samenwerkt met de launcher.

**Officiële documentatie:**

- Algemeen: <https://docs.espressif.com/projects/esp-idf/en/stable/esp32/>
- Voor deze versie en deze chip (ESP32-P4):
  <https://docs.espressif.com/projects/esp-idf/en/v6.0.2/esp32p4/get-started/index.html>
- De installatiemethode die CPP gebruikt (met `git clone`, `install.sh` en `export.sh`):
  <https://docs.espressif.com/projects/esp-idf/en/v6.0.2/esp32p4/get-started/linux-macos-setup-legacy.html>

Espressif raadt sinds v6.0 een installatieprogramma aan, de *ESP-IDF Installation Manager* (EIM). CPP's
buildscript verwacht echter een ESP-IDF-map met daarin `export.sh` (de methode die Espressif "legacy" noemt). Die
methode gebruikt deze handleiding. EIM is met CPP niet getest.

Installeren, controleren en activeren: stap 6 en 8 in hoofdstuk 3.

### WHY2025-patch

**Wat het is.** Een kleine aanpassing aan ESP-IDF zelf, gemaakt voor de WHY2025-badge. Het werkgeheugen van de
badge (PSRAM) werkt niet betrouwbaar op de snelheden die standaard in ESP-IDF zitten: boven 160 MHz ontstaan
schrijffouten. De patch voegt een instelling van **150 MHz** toe (`CONFIG_SPIRAM_SPEED_150M`).

**Waarom standaard ESP-IDF niet genoeg is.** CPP's instellingen (`cpc-badge-app/sdkconfigs/why2025`) vragen om
150 MHz. Zonder patch kent ESP-IDF die instelling niet, en de badge-software (de BSP) stopt een build die het
geheugen sneller zou laten lopen.

**Waar de patch vandaan komt.** De patch is geen onderdeel van CPP zelf. Hij hoort bij het project
[sebastius/why2025-tanmatsu](https://github.com/sebastius/why2025-tanmatsu), dat de Tanmatsu launcher naar de
WHY2025-badge heeft overgezet. CPP haalt dat project op met `tools/get_deps.sh`, op een vaste versie (commit
`aa9f1bd`), naar de map `third_party/why2025-tanmatsu/`. Daarin staan:

- de patch zelf: `third_party/why2025-tanmatsu/patches/esp-idf/0001-esp32p4-psram-150-and-160-mhz.patch`
- het script dat hem toepast: `third_party/why2025-tanmatsu/tools/patch_esp_idf.sh`

Het script is veilig om vaker te draaien: een patch die al is toegepast, slaat het over.

Toepassen en controleren: stap 7 in hoofdstuk 3.

### Ninja

**Wat het is.** Een programma dat het bouwen organiseert: het bepaalt welke bestanden opnieuw gecompileerd moeten
worden en in welke volgorde. ESP-IDF gebruikt het onder de motorkap.

**Waarom verplicht.** CPP's buildscript (`tools/build_badge.sh`) weigert zonder Ninja te bouwen. Het alternatief
(make) breekt op mappen met een spatie in de naam, zoals `Dev AI`.

### Python 3

**Wat het is.** Een programmeertaal. ESP-IDF is grotendeels in Python geschreven (`idf.py`, het
installatiescript, de hulpprogramma's). CPP gebruikt Python voor het versiebeheer (`tools/release.py`), het verpakken
van de release (`tools/package_release.py`), tests en de lokale webserver van de webflasher.

**Welke versie.** ESP-IDF v6.0.2 vraagt **Python 3.10 of nieuwer**. Debian 12 heeft 3.11, Debian 13 heeft 3.13; dat
is allebei goed. CPP's eigen scripts stellen geen hogere eis.

### Node.js 18 of nieuwer

**Wat het is.** Node.js voert JavaScript uit buiten de browser. **npm** is de pakketbeheerder die bij Node.js hoort;
dat zijn twee verschillende programma's.

**Waarvoor CPP het nodig heeft.** Alleen voor de **tests van de webflasher** (`make test`). De webflasher zelf is
een gewone website zonder buildstap: de browser voert de JavaScript uit, niet Node.js. `cpc-installer/package.json`
vraagt Node.js 18 of nieuwer en heeft **geen** afhankelijkheden.

**npm** is niet nodig: de Makefile roept de tests rechtstreeks met `node` aan. Wie npm toch heeft, kan de
webflashertests ook draaien met `cd cpc-installer && npm test`.

**Officiële bron:** <https://nodejs.org/>. Op Debian kan het ook met `apt` (stap 5).

### make

**Wat het is.** Een programma dat vaste projectcommando's uitvoert. De lijst staat in het bestand `Makefile` in de
projectmap. Je typt `make` en de naam van het commando.

Commando's die in CPP bestaan:

| Commando | Wat het doet | ESP-IDF nodig? |
| --- | --- | --- |
| `make test` | alle tests op je computer, geen badge nodig | nee |
| `make release` | bouwt de app en zet hem in de webflasher (`cpc-installer/firmware/`) | ja |
| `make syntax` | controleert de broncode tegen de echte ESP-IDF-bestanden (downloadt eenmalig ca. 100 MB) | nee |
| `make preview` | tekent de schermen van de badge als plaatjes in `tools/out/` | nee |
| `make test-release`, `test-core`, `test-badge`, `test-installer`, `test-appfs`, `test-pages` | onderdelen van `make test` apart | nee |
| `make deps` | haalt `third_party/` op als die er nog niet is | nee |

### Bash

**Wat het is.** Bash is het programma dat de commando's uitvoert die je in de terminal typt. CPP's buildscripts
(`tools/*.sh`) en ESP-IDF's `export.sh` zijn Bash-scripts. Debian heeft Bash standaard.

### Overige pakketten

Git (broncode downloaden), een C-compiler (`build-essential`, voor de tests op je computer) en de pakketten die
Espressif voor ESP-IDF opgeeft. Ze staan allemaal in stap 2.

---

## 2. Werken met de terminal

**Terminal openen (Debian).** Open het menu (bij GNOME: *Activiteiten*, linksboven), typ `Terminal` en klik op het
programma. Er opent een venster waarin je commando's typt.

**Een commando uitvoeren.** Kopieer het commando uit een codeblok, plak het in de terminal (rechtermuisknop →
*Plakken*, of `Ctrl+Shift+V`) en druk op Enter. Voer elk codeblok apart uit en kijk of de uitkomst klopt met wat
eronder staat.

**`sudo`.** Commando's die met `sudo` beginnen, veranderen iets aan het systeem en vragen om je wachtwoord.
Tijdens het typen zie je geen tekens; dat is normaal. Alle `sudo`-stappen staan hieronder gemarkeerd.

**`~`** betekent je eigen thuismap, bijvoorbeeld `/home/jouwnaam`.

**Nieuwe terminal.** Instellingen die je met `export.sh` activeert, gelden alleen in dat ene terminalvenster. Open
je een nieuwe terminal, dan activeer je ESP-IDF opnieuw (stap 8).

---

## 3. Installatie op Debian, stap voor stap

Getest uitgangspunt: Debian 12 of nieuwer. Op Ubuntu werken dezelfde commando's.

### Stap 1: Debian bijwerken (sudo)

```sh
sudo apt update
```

Haalt de nieuwste lijst met pakketten op. Je ziet regels die met `Get:` of `Hit:` beginnen en aan het eind
*Reading package lists... Done*.

```sh
sudo apt upgrade
```

Werkt geïnstalleerde pakketten bij. Bevestig met `Y` en Enter als erom gevraagd wordt.

### Stap 2: basispakketten installeren (sudo)

De pakketten die Espressif voor ESP-IDF opgeeft, plus `build-essential` (C-compiler en make), `nodejs` en `git`:

```sh
sudo apt install git wget flex bison gperf python3 python3-pip python3-venv cmake ninja-build ccache libffi-dev libssl-dev dfu-util libusb-1.0-0 build-essential make nodejs
```

Dit duurt even. Aan het eind geen foutmelding; *is already the newest version* bij een pakket is ook goed.

### Stap 3: Python controleren

```sh
python3 --version
```

Verwacht: `Python 3.10` of hoger, bijvoorbeeld `Python 3.11.2`. Een lagere versie: werk Debian bij naar versie 12
of nieuwer.

```sh
python3 -m venv --help
```

Verwacht: een helptekst die met `usage: venv` begint. ESP-IDF heeft dit nodig om zijn eigen Python-omgeving te
maken.

### Stap 4: Ninja, make en Bash controleren

Ninja en make zijn in stap 2 al geïnstalleerd. Los installeren kan ook (sudo):

```sh
sudo apt install ninja-build
```

```sh
sudo apt install make
```

Controleren:

```sh
ninja --version
```

Verwacht: een versienummer, bijvoorbeeld `1.11.1`.

```sh
make --version
```

Verwacht: eerste regel `GNU Make 4.3` (of hoger).

```sh
bash --version
```

Verwacht: eerste regel `GNU bash, version 5...`.

### Stap 5: Node.js controleren

```sh
node --version
```

Verwacht: `v18` of hoger, bijvoorbeeld `v18.19.0` (Debian 12) of `v20...` (Debian 13).

- `command not found`: voer stap 2 opnieuw uit.
- Lager dan v18: installeer een nieuwere versie via <https://nodejs.org/> (kies *Download* en volg de
  aanwijzingen voor Linux), en controleer daarna opnieuw.

Optioneel, alleen als je `npm test` wilt gebruiken (sudo):

```sh
sudo apt install npm
```

```sh
npm --version
```

Verwacht: een versienummer.

### Stap 6: ESP-IDF v6.0.2 installeren

Geen `sudo` nodig. ESP-IDF komt in de map `~/esp/esp-idf-v6.0.2`. Gebruik een pad **zonder spaties**.

```sh
mkdir -p ~/esp
```

Maakt de map `esp` in je thuismap. Geen uitvoer.

```sh
cd ~/esp
```

Gaat die map in. Geen uitvoer.

```sh
git clone -b v6.0.2 --recursive https://github.com/espressif/esp-idf.git esp-idf-v6.0.2
```

Downloadt ESP-IDF v6.0.2 met alle onderdelen. Dit is enkele GB en kan een kwartier of langer duren. Aan het eind
staat je weer bij de prompt, zonder `fatal:`-melding.

```sh
./esp-idf-v6.0.2/install.sh esp32p4
```

Installeert de compiler en hulpprogramma's voor de ESP32-P4 (in de verborgen map `~/.espressif`). Duurt een paar
minuten. Verwacht aan het eind een melding dat alles klaar is, met de aanwijzing om `export.sh` te gebruiken, en
geen `ERROR`.

Controleren welke versie je hebt:

```sh
git -C ~/esp/esp-idf-v6.0.2 describe --tags
```

Verwacht: `v6.0.2`.

### Stap 7: WHY2025-patch toepassen (configureren, eenmalig)

De patch zit in een project dat CPP ophaalt. Download daarom eerst CPP (stap 9) als je dat nog niet gedaan hebt, en
voer dit uit **vanuit de CPP-projectmap**:

```sh
cd ~/CPP-Chaos-Pixel-Party
```

(Gebruik het pad waar jouw kopie van CPP staat.)

```sh
tools/get_deps.sh
```

Haalt het WHY2025-project en de Tanmatsu launcher op in `third_party/`. Verwacht twee regels:
`why2025-tanmatsu at aa9f1bd in third_party/` en `tanmatsu-launcher at 60fc4af in third_party/`.

```sh
third_party/why2025-tanmatsu/tools/patch_esp_idf.sh ~/esp/esp-idf-v6.0.2
```

Past de patch toe op je ESP-IDF. Verwacht: `applied: 0001-esp32p4-psram-150-and-160-mhz.patch`. Was hij er al,
dan: `already applied: 0001-esp32p4-psram-150-and-160-mhz.patch`.

**Controleren of de patch aanwezig is:**

```sh
grep -c SPIRAM_SPEED_150M ~/esp/esp-idf-v6.0.2/components/esp_psram/esp32p4/Kconfig.spiram
```

Verwacht: een getal groter dan `0`. Bij `0` ontbreekt de patch: voer het patchscript opnieuw uit.

Het patchscript zelf opnieuw draaien is ook een controle: `already applied` betekent dat de patch erin zit.

Let op: zet je ESP-IDF later opnieuw neer of werk je hem bij, pas de patch dan opnieuw toe.

### Stap 8: ESP-IDF activeren (elke nieuwe terminal)

```sh
. ~/esp/esp-idf-v6.0.2/export.sh
```

Let op de punt en de spatie aan het begin. Verwacht: een paar regels uitleg en aan het eind een melding dat je nu
ESP-IDF-projecten kunt bouwen, zonder `ERROR`.

Controleren:

```sh
idf.py --version
```

Verwacht: `ESP-IDF v6.0.2`. Staat er `v6.0.2-dirty`, dan komt dat door de WHY2025-patch: dat is normaal.

Dit geldt alleen voor dit terminalvenster. In een nieuw venster voer je `export.sh` opnieuw uit.

### Stap 9: CPP-broncode downloaden

```sh
cd ~
```

```sh
git clone https://github.com/paavb/CPP-Chaos-Pixel-Party.git
```

Verwacht: *Cloning into 'CPP-Chaos-Pixel-Party'...* en geen foutmelding. De broncode staat nu in
`~/CPP-Chaos-Pixel-Party`.

```sh
cd ~/CPP-Chaos-Pixel-Party
```

Ga daarna terug naar stap 7 als je die nog niet hebt uitgevoerd.

### Stap 10: buildomgeving controleren

In de CPP-projectmap:

```sh
python3 tools/release.py show
```

Verwacht: de versie en revision van de broncode, bijvoorbeeld `0.2.2 1`.

```sh
make test
```

Draait alle tests. De eerste keer haalt het ook `third_party/` op als die er nog niet is. Verwacht: regels als
`608 checks, 0 failed` en `all passed`, en geen regel met `Error`. Duurt een paar minuten.

Eén regel mag `SKIPPED` zeggen: `installer pages in Chromium: SKIPPED (Python package 'playwright' not installed …)`.
Die test is optioneel; de rest van de tests gaat gewoon door.

---

## 4. Bouwen en testen

Elke keer dat je gaat bouwen:

**1. Open een terminal** (hoofdstuk 2).

**2. Activeer ESP-IDF:**

```sh
. ~/esp/esp-idf-v6.0.2/export.sh
```

Verwacht: geen `ERROR`; daarna werkt `idf.py --version`.

**3. Ga naar de projectmap:**

```sh
cd ~/CPP-Chaos-Pixel-Party
```

Staat de map op een pad met spaties, zet het pad dan tussen aanhalingstekens, bijvoorbeeld
`cd ~/"Documents/Dev AI/CPP"` (de `~` buiten de aanhalingstekens). ESP-IDF zelf mag niet op een pad met spaties staan; de CPP-map wel.

**4. Tests uitvoeren** (geen badge nodig):

```sh
make test
```

Verwacht: alle onderdelen `0 failed` / `all passed`.

**5. Firmware bouwen en klaarzetten voor de webflasher:**

```sh
make release
```

Dit doet twee dingen:

- `tools/build_badge.sh` compileert de app met ESP-IDF en controleert grootte, opbouw en versie. De eerste build
  duurt een aantal minuten; volgende builds zijn sneller. Verwacht aan het eind:
  `Built cpc-badge-app/build/why2025/application.bin (… bytes, version 0.2.2)`.
- `tools/package_release.py` zet de app in de webflasher. Verwacht: een blok tekst met `"version"`, `"revision"`,
  `"size"`, `"md5"` en `"sha256"`.

Het resultaat staat in `cpc-installer/firmware/`:

| Bestand | Wat |
| --- | --- |
| `cpc-why2025.bin` | de app |
| `manifest.json` | versie, revision, grootte en controlegetallen |
| `metadata.json` | gegevens voor de launcher |

`make release` vervangt wat er in `cpc-installer/firmware/` stond. Wil je een eerdere build bewaren, kopieer hem dan
eerst naar een eigen map onder `dist/` (zie `docs/BUILD_RELEASE_AND_WEBFLASHER.md`).

**6. Installeren** gaat met de webflasher, niet met ESP-IDF:

```sh
python3 -m http.server -d cpc-installer 8000
```

Open <http://localhost:8000> in Chrome of Edge. Verdere uitleg: `docs/BUILD_RELEASE_AND_WEBFLASHER.md`, hoofdstuk 5
en 6. Stoppen: `Ctrl+C` in de terminal.

---

## 5. Veelvoorkomende fouten

| Wat je ziet | Oorzaak | Oplossing |
| --- | --- | --- |
| `idf.py: command not found` | ESP-IDF is niet geactiveerd in deze terminal | stap 8: `. ~/esp/esp-idf-v6.0.2/export.sh` |
| `.../export.sh: No such file or directory` | ESP-IDF staat ergens anders, of stap 6 is niet gelukt | controleer het pad met `ls ~/esp`; herhaal stap 6 |
| `Ninja is needed to build CPP` | Ninja ontbreekt | `sudo apt install ninja-build` |
| een buildfout over de PSRAM-snelheid of `SPIRAM_SPEED_150M` | de WHY2025-patch ontbreekt | stap 7 |
| `application.bin says version '…', release.json says '…'` | oude build of verkeerde map | voer `make release` opnieuw uit in de juiste projectmap |
| `out of step with release.json: …` | versiebestanden lopen niet gelijk | `python3 tools/release.py sync`, daarna `make test` |
| `application.bin is … bytes: too big for the AppFS bootloader` | de app is te groot voor de badge | geen installatie mogelijk; meld het als probleem |
| `node: command not found` | Node.js ontbreekt | stap 2 of stap 5 |
| `fatal: unable to access 'https://github.com/…'` bij `get_deps.sh` of `git clone` | geen internet of GitHub onbereikbaar | controleer de verbinding en probeer opnieuw |
| `… checks, N failed` met N groter dan 0 | een test faalt | niet releasen; meld het met de uitvoer van `make test` |
| `Permission denied` bij `./install.sh` of `tools/…sh` | het script is niet uitvoerbaar | `chmod +x <script>` of start met `bash <script>` |

Zoek bij een onduidelijke fout naar de **eerste** regel met `error` of `Error` in de uitvoer: daar staat meestal de
echte oorzaak.

---

## 6. Windows en macOS

### Windows: via WSL2

**Wat WSL2 is.** WSL2 (Windows Subsystem for Linux) is een Linux-omgeving binnen Windows. Je krijgt een echte
Linux-terminal, zonder aparte computer of herstart naar Linux. CPP's buildscripts zijn Bash-scripts en kunnen niet
direct in PowerShell of de opdrachtprompt draaien; binnen WSL2 wel.

**Installeren:** <https://learn.microsoft.com/en-us/windows/wsl/install>. Kies **Debian** of **Ubuntu** als
distributie. In het kort, in PowerShell als administrator:

```powershell
wsl --install -d Debian
```

Herstart Windows als daarom gevraagd wordt en stel bij de eerste start een Linux-gebruikersnaam en wachtwoord in.

**Daarna:** open de Debian-terminal (startmenu → *Debian*) en volg hoofdstuk 3 en 4 daarbinnen. ESP-IDF, Python,
Node.js en de CPP-broncode installeer je allemaal **binnen WSL2**, niet in Windows. Zet de projectmap in de
Linux-thuismap (`~`), niet onder `/mnt/c/…`; daar is bouwen veel trager.

**USB en de badge.** WSL2 ziet USB-apparaten standaard niet. Voor CPP is dat meestal geen probleem:

- De **webflasher** draai je in Chrome of Edge in **Windows**. Start de webserver in WSL2
  (`python3 -m http.server -d cpc-installer 8000`) en open <http://localhost:8000> in de Windows-browser. De badge
  blijft gewoon met Windows verbonden.
- Wil je vanuit WSL2 zelf bij de seriële poort (bijvoorbeeld een seriële monitor op `/dev/ttyUSB0`), dan is extra
  USB-doorgifte nodig: <https://learn.microsoft.com/en-us/windows/wsl/connect-usb>. Dat is met CPP niet getest. Een
  seriële monitor in Windows zelf (COM-poort, 115200 baud) werkt ook.

### macOS

De **geteste ontwikkelomgeving is Debian/Linux**. ESP-IDF ondersteunt macOS en CPP's buildscript houdt rekening
met macOS, maar het project heeft de volledige build op macOS niet getest. Daarom staat hier geen eigen
stappenplan. Wie het wil proberen: volg Espressifs macOS-instructies voor de methode met `install.sh`
(<https://docs.espressif.com/projects/esp-idf/en/v6.0.2/esp32p4/get-started/linux-macos-setup-legacy.html>), pas
daarna stap 7 en hoofdstuk 4 toe, en meld je resultaat.

---

## 7. Controlelijst

| | Controle | Commando | Verwacht |
| --- | --- | --- | --- |
| [ ] | Debian/Linux werkt | `cat /etc/debian_version` | `12…` of hoger |
| [ ] | Bash beschikbaar | `bash --version` | `GNU bash, version 5…` |
| [ ] | Python-versie correct | `python3 --version` | 3.10 of hoger |
| [ ] | Ninja geïnstalleerd | `ninja --version` | een versienummer |
| [ ] | make geïnstalleerd | `make --version` | `GNU Make …` |
| [ ] | Node.js-versie correct | `node --version` | `v18` of hoger |
| [ ] | ESP-IDF v6.0.2 beschikbaar | `git -C ~/esp/esp-idf-v6.0.2 describe --tags` | `v6.0.2` |
| [ ] | WHY2025-patch aanwezig | `grep -c SPIRAM_SPEED_150M ~/esp/esp-idf-v6.0.2/components/esp_psram/esp32p4/Kconfig.spiram` | groter dan `0` |
| [ ] | ESP-IDF-omgeving geactiveerd | `idf.py --version` | `ESP-IDF v6.0.2` (of `v6.0.2-dirty`) |
| [ ] | CPP-broncode beschikbaar | `python3 tools/release.py show` (in de projectmap) | versie en revision |
| [ ] | Tests geslaagd | `make test` | `0 failed`, geen `Error` |
| [ ] | Build succesvol uitgevoerd | `make release` | `Built cpc-badge-app/build/why2025/application.bin …` |

Werk deze handleiding bij zodra de buildvereisten veranderen (een andere ESP-IDF-versie, een nieuwe patch, een
nieuw hulpprogramma).
