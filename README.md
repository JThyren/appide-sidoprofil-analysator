# Sidoprofil

Mobilanpassad webbapp (PWA) som hjälper en person att förstå sin egen sidoprofil inför ett besök hos tandreglerare eller käkkirurg. Utbildningsverktyg, ingen medicinsk diagnos eller prognos.

## Köra

```
npm start        # valfri statisk server fungerar, det finns inget byggsteg
npm test         # enhetstester, kräver bara Node 20+
```

Kamera, vattenpass och offline-läge kräver HTTPS eller `localhost`. GitHub Pages räcker: lägg upp mappen som den är. Höj `VERSION` i `sw.js` vid varje ny version, annars får återkommande användare den gamla.

## Flöde

Foto → Vågrät → Punkter → Analys → Testa → Jämför → Kort. Användaren tar en bild av höger och en av vänster sida. Varje sida har egen vågrätning, egna punkter, egna reglage och egen ångra-historik, och växlas med knapparna ovanför bilden. I Testa går det att lägga på en eller flera referenslinjer medan reglagen dras. Jämför visar ändringarna på båda sidorna och hur originalbilderna skiljer sig åt. Det går att fortsätta med bara en sida.

**3D:** Skanning → Rikta in → Punkter → 3D → Kort. Huvudet skannas med en annan app och filen öppnas här. Appen letar upp ansiktet, lägger det rakt och föreslår 19 punkter. Sedan går det att vrida huvudet, flytta ljuset, visa hud, lera eller höjdlinjer, ändra kindben, käkvinklar, haka och läpp (parvis eller per sida) och se en karta över asymmetrin. Foton och skanning kan ligga på samma kort.

| Format | Stöd |
| --- | --- |
| OBJ | Med MTL och bild, eller färg per hörn. Välj alla filer på en gång, eller en zip |
| GLB, GLTF | Med inbäddad eller medskickad bild. Inte Draco- eller Meshopt-komprimerat |
| PLY | Text och binärt, färg per hörn eller bild |
| STL | Utan färg, eftersom formatet saknar det |
| USDZ | Nej. Exportera i ett annat format |

Taket är 3 miljoner ytor. Bilder större än 4096 px förminskas.

## Filer

| Fil | Ansvar |
| --- | --- |
| `js/geometry.js` | Vågrätning, mått, osäkerhet, riktvärden (`REF`) |
| `js/detect.js` | Hittar profilens kontur och föreslår punkter |
| `js/sides.js` | Höger och vänster sida, skillnaden mellan dem |
| `js/sclera.js` | Jämför undervita i avslappnad och rak bild |
| `js/morph.js` | Reglagen för näsa, läpp, käke och hakveck, och låsningen av resten |
| `js/text.js` | All förklarande text, varningar och frågor till läkaren |
| `js/overlay.js`, `js/stage.js` | Linjer, punkter, förstoringsglas och zoom |
| `js/camera.js`, `js/exif.js` | Guidad fotografering, vattenpass, brännvidd |
| `js/card.js`, `js/pdf.js` | Konsultationskortet som PDF och PNG, med en egen sida för ändringarna |
| `js/mesh.js` | Läser 3D-filer och zip |
| `js/head.js` | Hittar ansiktet och mittplanet, föreslår punkter, reglage, mått och asymmetri i 3D |
| `js/view3d.js` | Ritar huvudet med WebGL 2: ljus, skuggor, höjdlinjer, konturlinje |
| `js/scan.js` | Stegen i 3D-läget |
| `js/head-demo.js` | Påhittat exempelhuvud, även facit i testerna |
| `js/app.js` | Flödet mellan stegen |
| `scripts/artifact.mjs` | Kopia i `dist/` för publicering som Claude-artefakt |

## Integritet

Inga bibliotek, ingen server och ingen spårning. Sidans CSP (`connect-src 'self'`) gör att webbläsaren stoppar anrop till andra värdar. Bilderna finns bara i minnet och försvinner när sidan stängs.

## Metodval

- **Extra punkter.** Näspelaren behövs för nasolabialvinkeln, som mäts mot näsans undersida och inte mot nästippen. Kindens framkant är skild från kalibreringspunkten vid ögonhålan, som ligger längre bak på sidan av ansiktet.
- **Hornhinna och kind** går inte att läsa av konturen. Orbital vector räknas därför först när användaren själv har satt dem.
- **Osäkerhet.** ± visar effekten av 1 mm fel per punkt och 2° fel i vågrätningen. Appen skriver bara "utanför riktvärdet" när hela intervallet ligger utanför.
- **Höger och vänster.** Sidorna mäts var för sig och osäkerheterna läggs ihop kvadratiskt. En skillnad lyfts bara fram när den är större än så. I en ren sidobild är konturen från panna till haka densamma från båda håll, så en skillnad där beror oftast på hur huvudet var vridet eller lutat. Kind och öga kan skilja sig på riktigt. Appen mäter alltså inte om käken är sned, det kräver en bild framifrån.
- **Rätt sida.** Näsan pekar åt höger när höger sida visas. Pekar den åt andra hållet varnar appen, men tillåter det eftersom selfies kan vara spegelvända.
- **Undervita.** Mäts i två sidobilder, vinkelrätt mot linjen öra–ögonhåla. Kvarstående vita (minst 1 mm) med skallen inom 5° från vågrätt räknas som verklig. Försvinner den, och den avslappnade bilden lutar minst 3° mer nedåt, räknas den som hållningsberoende. Gränserna är appens egna och bör granskas kliniskt.
- **Skala.** Utan eget mått antas 117 mm mellan näsrot och haktipp. Det är en schablon, inte ett publicerat normvärde.
- **Mittplanet i 3D** är det plan där panna, ögon och näsrot speglas bäst på sig själva. Mun och käke räknas inte in, för det är deras avvikelse som ska mätas.
- **Asymmetri i 3D** är avståndet från varje ställe till den andra sidan, speglad, som medelvärde inom 11 mm från punkten. Osäkerheten (2 mm, käkvinklarna 3 mm) är appens egen uppskattning av skanningens och mittplanets fel och bör granskas.
- **Skala i 3D** tas från filen. Enheten gissas av storleken. Är avståndet näsrot–haktipp inte 85–150 mm räknas skalan om, och det står på kortet.
- **Reglagen i 3D** flyttar hudytan efter samma regler som i fotona. Kindreglagen rör aldrig ögat. De säger inget om hur ben, implantat eller mjukdelar beter sig.
- **Kameran i 3D** saknar perspektiv, så att konturen går att jämföra med ett foto taget på avstånd.
- **Barcelona Line** är framtagen för överkäkens framtänder, som inte syns på ett foto. Appen anger därför inget riktvärde för mjukdelarna mot den linjen.

## Att granska före lansering

- Riktvärdena i `REF` och texterna i `js/text.js` bör läsas av en ortodontist eller käkkirurg. Arnett-värdena är hämtade via sekundärkällor och bör kontrolleras mot originalartikeln.
- Konturdetekteringen är testad på en tecknad profil, syntetiska konturer och ett 3D-skannat huvud. Den behöver prövas på riktiga foton med olika hudton, skägg, hår och ljus.
- 3D-läget är testat med ett påhittat huvud, en riktig ansiktsskanning med hudtextur och en ansiktsmodell. Det behöver prövas med filer direkt från telefonappar, med hår, skägg och ojämna öron, och på en riktig telefon.
- Om appen räknas som medicinteknisk produkt enligt MDR beror på avsedd användning och hur den marknadsförs. Ta reda på det innan den sprids.

Typsnitt: Schibsted Grotesk, SIL Open Font License (`fonts/OFL.txt`).
