# Sidoprofil

Mobilanpassad webbapp (PWA) som hjälper en person att förstå sin egen sidoprofil inför ett besök hos tandreglerare eller käkkirurg. Utbildningsverktyg, ingen medicinsk diagnos eller prognos.

## Köra

```
npm start        # valfri statisk server fungerar, det finns inget byggsteg
npm test         # enhetstester, kräver bara Node 20+
```

Kamera, vattenpass och offline-läge kräver HTTPS eller `localhost`. GitHub Pages räcker: lägg upp mappen som den är. Höj `VERSION` i `sw.js` vid varje ny version, annars får återkommande användare den gamla.

## Filer

| Fil | Ansvar |
| --- | --- |
| `js/geometry.js` | Vågrätning, mått, osäkerhet, riktvärden (`REF`) |
| `js/detect.js` | Hittar profilens kontur och föreslår punkter |
| `js/sclera.js` | Jämför undervita i avslappnad och rak bild |
| `js/morph.js` | Reglagen i steget Testa: gränser (`CONTROLS`), hur mycket huden följer med (`RATIO`) och själva bildförändringen |
| `js/text.js` | All förklarande text, varningar och frågor till läkaren |
| `js/overlay.js`, `js/stage.js` | Linjer, punkter, förstoringsglas och zoom |
| `js/camera.js`, `js/exif.js` | Guidad fotografering, vattenpass, brännvidd |
| `js/card.js`, `js/pdf.js` | Konsultationskortet som PDF och PNG |
| `js/app.js` | Flödet mellan stegen |
| `scripts/artifact.mjs` | Kopia i `dist/` för publicering som Claude-artefakt |

## Integritet

Inga bibliotek, ingen server och ingen spårning. Sidans CSP (`connect-src 'self'`) gör att webbläsaren stoppar anrop till andra värdar. Bilden finns bara i minnet och försvinner när sidan stängs.

## Metodval

- **Extra punkter.** Käkvinkel, hakans underkant och halsvinkel används bara i steget Testa. De två sista läses ur konturen, käkvinkeln måste användaren sätta själv. Näspelaren behövs för nasolabialvinkeln, som mäts mot näsans undersida och inte mot nästippen. Kindens framkant är skild från kalibreringspunkten vid ögonhålan, som ligger längre bak på sidan av ansiktet.
- **Hornhinna och kind** går inte att läsa av konturen. Orbital vector räknas därför först när användaren själv har satt dem.
- **Osäkerhet.** ± visar effekten av 1 mm fel per punkt och 2° fel i vågrätningen. Appen skriver bara "utanför riktvärdet" när hela intervallet ligger utanför.
- **Undervita.** Mäts i två sidobilder, vinkelrätt mot linjen öra–ögonhåla. Kvarstående vita (minst 1 mm) med skallen inom 5° från vågrätt räknas som verklig. Försvinner den, och den avslappnade bilden lutar minst 3° mer nedåt, räknas den som hållningsberoende. Gränserna är appens egna och bör granskas kliniskt.
- **Reglagen** anger hur långt benet, tänderna eller implantatet flyttas. Varje reglage är ett eget, avgränsat fält. Fälten körs efter varandra i stället för att summeras, så att bilden aldrig viker sig. Testerna kontrollerar det för alla ändlägen.
- **Hur mycket huden följer med** (`RATIO`), i andel av benets rörelse:

  | Rörelse | Andel i appen | Underlag |
  | --- | --- | --- |
  | Överkäke → nästipp | 0,30 | 0,24–0,35 i [systematisk översikt 2013](https://pubmed.ncbi.nlm.nih.gov/24103543) |
  | Överkäke → näsbas | 0,55 | 55–57 % i [översikt av patienter med läpp-käk-gomspalt](https://sage.cnpereading.com/doi/10.1177/10556656261462303), alltså en annan grupp |
  | Överkäke → överläpp | 0,65 | 0,36–1,43 i översikten från 2013. Mycket stor spridning |
  | Underkäke → underläpp | 0,55 | 50–55 %, [Joss m.fl. 2010](https://boris.unibe.ch/458) och [Joss och Thüer 2008](https://academic.oup.com/ejo/article/30/1/16/473246) |
  | Underkäke → hakveck och haka | 1,0 | Samma källor |
  | Hakplastik framåt, bakåt | 0,90, 0,55 | [San Miguel Moragas m.fl. 2015](https://pubmed.ncbi.nlm.nih.gov/26321067) |
  | Infraorbitalt implantat | 0,85 | 88 % för kindimplantat i ett [konferensabstrakt](https://epostersonline.com/aaps2026/poster/7), lägre för tjocka implantat |
  | Käkvinkelimplantat | 0,65 | 66 % i en studie med sex patienter, [Atef m.fl. 2021](https://pubmed.ncbi.nlm.nih.gov/34328575) |

- **Huden under hakan.** Avståndet hakans underkant–halsvinkel ändras när hakan flyttas, men huden har ungefär samma längd. Buktningen, som läses ur konturen, måste därför minska när hakan går framåt och öka när den går bakåt. Reglaget ”Hur lätt huden stramas” styr hur stor del av effekten som visas. I en [översikt om underkäksframflyttning](https://apospublications.com/cervicomental-angle-changes-observed-after-mandibular-advancement-surgery-a-systematic-review/) blev halsvinkeln skarpare hos 50–60 % och oförändrad hos 30–40 %, så effekten är inte säker.
- **Implantatens bredd** syns inte från sidan. Den visas bara som svagt ljus och skugga, med antagandet att ljuset kommer uppifrån.
- **Appens egna antaganden**, utan källa: nästippens lyft (0,1), halsvinkelns rörelse (0,1), hur långt åt sidorna varje rörelse tonar ut, hudens elasticitet och ljusets styrka.
- **Skala.** Utan eget mått antas 117 mm mellan näsrot och haktipp. Det är en schablon, inte ett publicerat normvärde.
- **Barcelona Line** är framtagen för överkäkens framtänder, som inte syns på ett foto. Appen anger därför inget riktvärde för mjukdelarna mot den linjen.

## Att granska före lansering

- Riktvärdena i `REF` och texterna i `js/text.js` bör läsas av en ortodontist eller käkkirurg. Arnett-värdena är hämtade via sekundärkällor och bör kontrolleras mot originalartikeln.
- Andelarna i `RATIO` och länkarna till källorna kommer från sökträffar och sammanfattningar. Artiklarna är inte lästa i original. Låt en käkkirurg granska dem och de egna antagandena ovan.
- Reglagen är testade på den tecknade profilen och en syntetisk 3D-modell (MakeHuman, CC0), inte på riktiga foton eller mot verkliga före- och efterbilder.
- Konturdetekteringen är testad på en tecknad profil, syntetiska konturer och ett 3D-skannat huvud. Den behöver prövas på riktiga foton med olika hudton, skägg, hår och ljus.
- Om appen räknas som medicinteknisk produkt enligt MDR beror på avsedd användning och hur den marknadsförs. Ta reda på det innan den sprids.

Typsnitt: Schibsted Grotesk, SIL Open Font License (`fonts/OFL.txt`).
