# Sidoprofil

Mobilanpassad webbapp (PWA) som hjälper en person att förstå sin egen sidoprofil inför ett besök hos tandreglerare eller käkkirurg. Utbildningsverktyg, ingen medicinsk diagnos eller prognos.

## Köra

```
npm start        # valfri statisk server fungerar, det finns inget byggsteg
npm test         # enhetstester, kräver bara Node 20+
```

Kamera, vattenpass och offline-läge kräver HTTPS eller `localhost`. GitHub Pages räcker: lägg upp mappen som den är. Höj `VERSION` i `sw.js` vid varje ny version, annars får återkommande användare den gamla.

## Flöde

Foto → Vågrät → Punkter → Analys → Testa → Jämför → Kort. Användaren tar en bild av höger och en av vänster sida. Varje sida har egen vågrätning, egna punkter, egna reglage och egen ångra-historik, och växlas med knapparna ovanför bilden. Jämför visar ändringarna på båda sidorna och hur originalbilderna skiljer sig åt. Det går att fortsätta med bara en sida.

## Filer

| Fil | Ansvar |
| --- | --- |
| `js/geometry.js` | Vågrätning, mått, osäkerhet, riktvärden (`REF`) |
| `js/detect.js` | Hittar profilens kontur och föreslår punkter |
| `js/sides.js` | Höger och vänster sida, skillnaden mellan dem |
| `js/sclera.js` | Jämför undervita i avslappnad och rak bild |
| `js/morph.js` | De tre reglagen och låsningen av övre ansiktet |
| `js/text.js` | All förklarande text, varningar och frågor till läkaren |
| `js/overlay.js`, `js/stage.js` | Linjer, punkter, förstoringsglas och zoom |
| `js/camera.js`, `js/exif.js` | Guidad fotografering, vattenpass, brännvidd |
| `js/card.js`, `js/pdf.js` | Konsultationskortet som PDF och PNG, med en egen sida för ändringarna |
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
- **Barcelona Line** är framtagen för överkäkens framtänder, som inte syns på ett foto. Appen anger därför inget riktvärde för mjukdelarna mot den linjen.

## Att granska före lansering

- Riktvärdena i `REF` och texterna i `js/text.js` bör läsas av en ortodontist eller käkkirurg. Arnett-värdena är hämtade via sekundärkällor och bör kontrolleras mot originalartikeln.
- Konturdetekteringen är testad på en tecknad profil, syntetiska konturer och ett 3D-skannat huvud. Den behöver prövas på riktiga foton med olika hudton, skägg, hår och ljus.
- Om appen räknas som medicinteknisk produkt enligt MDR beror på avsedd användning och hur den marknadsförs. Ta reda på det innan den sprids.

Typsnitt: Schibsted Grotesk, SIL Open Font License (`fonts/OFL.txt`).
