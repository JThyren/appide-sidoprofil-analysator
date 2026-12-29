# Sidoprofil

Mobilanpassad webbapp (PWA) som hjälper en person att förstå sin egen sidoprofil inför ett besök hos tandreglerare eller käkkirurg. Utbildningsverktyg, ingen medicinsk diagnos eller prognos.

## Köra

```
npm start        # valfri statisk server fungerar, det finns inget byggsteg
npm test         # enhetstester, kräver bara Node 20+
```

Kamera, vattenpass och offline-läge kräver HTTPS eller `localhost`. GitHub Pages räcker: lägg upp mappen som den är. Höj `VERSION` i `sw.js` vid varje ny version, annars får återkommande användare den gamla.

## Flöde

Foto → Vågrät → Punkter → Analys → Testa → Jämför → Kort. Användaren tar en bild av höger och en av vänster sida. Varje sida har egen vågrätning, egna punkter, egna reglage och egen ångra-historik, och växlas med knapparna ovanför bilden. Alla bilder går att nypa, dra och dubbeltrycka i som i Foton på iPhone. Bildytan kan visas i helskärm med punkter och knappar kvar. Ett nyp flyttar aldrig en punkt. I Testa ändras näsa, haka och hals del för del, med reglage eller genom att dra i punkterna. Det går att lägga på en eller flera referenslinjer medan reglagen dras, dölja punkter och linjer var för sig och spara en stor bild med originalet och en sammanfattning. Infoknappen visar varje linjes riktvärde som ett fält i den egna profilen. Jämför visar ändringarna på båda sidorna och hur originalbilderna skiljer sig åt. Det går att fortsätta med bara en sida.

**Framifrån:** Foto → Punkter → Testa. Användaren trycker ut pupiller, mun och haka, och appen föreslår tolv punkter till. Sedan går det att ändra underkäke, haka, käkvinklar, kindben och överkäke, parvis eller per sida, med reglage eller genom att dra i punkterna. En framflyttning visas som ljus och skugga, och ljuset går att dra åt olika håll. Ändringarna från sidobilderna går att hämta, och resultatet kommer med på kortet.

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
| `js/morph.js` | Reglagen i steget Testa: gränser (`CONTROLS`), hur mycket huden följer med (`RATIO`) och själva bildförändringen |
| `js/relief.js` | Framifrån: förslag på punkter, reliefen, reglagen, ljus och skugga |
| `js/front.js` | Stegen i läget Framifrån |
| `img/front.jpg` | Exempelbilden framifrån, en bild av det påhittade huvudet i `js/head-demo.js` |
| `js/text.js` | All förklarande text, varningar och frågor till läkaren |
| `js/overlay.js`, `js/stage.js` | Linjer, punkter, förstoringsglas och zoom |
| `js/camera.js`, `js/exif.js` | Guidad fotografering, vattenpass, brännvidd |
| `js/card.js`, `js/pdf.js` | Konsultationskortet som PDF och PNG, med en egen sida för ändringarna |
| `js/zoom.js` | Nyp, dra, dubbeltryck och glid, delas av bildytan och helskärmen |
| `js/viewer.js` | Bilder i helskärm |
| `js/info.js` | Rutan som förklarar linjerna och riktvärdena |
| `js/shot.js` | Den stora bilden efter ändringarna, och att spara filer |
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

- **Extra punkter.** Käkvinkel, hakans underkant, under hakan, halsvinkel och halsens framkant används bara i steget Testa. Alla utom käkvinkeln läses ur konturen, den måste användaren sätta själv. Näspelaren behövs för nasolabialvinkeln, som mäts mot näsans undersida och inte mot nästippen. Kindens framkant är skild från kalibreringspunkten vid ögonhålan, som ligger längre bak på sidan av ansiktet.
- **Näsan** har åtta punkter: näsrot, näsrygg, ovanför tippen, tipp, under tippen, näspelare, näsbas och näsvingens bakkant. Sju läses ur konturen, näsvingens bakkant måste användaren sätta själv. Näsbasen och näsvingens bakkant står still när näsan ändras. Reglagen för näsan anger direkt hur huden flyttas, så där finns ingen andel i `RATIO`. Punkterna går också att dra i bilden, och draget räknas om till samma reglage (`pull` i `js/morph.js`).
- **Vridning av käkarna.** Stämmer bettet vrids över- och underkäken som ett stycke, så reglagen är kopplade från början: samma grader kring samma punkt, framtändernas skär. Kopplingen går att slå av. Moturs går hakan framåt och näsbasen bakåt. Att vridningen sker kring framtänderna är ett antagande, en riktig plan kan välja en annan punkt. Huden följer överkäkens vridning med samma andelar som när den flyttas framåt.
- **Halsen** står still när underkäken eller hakan flyttas. Punkten på halsens framkant visar var den går. Framåt ligger även rundningen närmast halsen kvar, så att vinkeln under hakan blir skarpare. Bakåt behövs hela sträckan mellan haka och hals för att huden ska få plats, och är den kort kan halsvinkeln följa med någon millimeter. Halsvinkeln och huden under hakan går att justera för hand. ”Vinkel under hakan” mäts mellan hakans underkant, halsvinkeln och halsens framkant.
- **Hornhinna och kind** går inte att läsa av konturen. Orbital vector räknas därför först när användaren själv har satt dem.
- **Osäkerhet.** ± visar effekten av 1 mm fel per punkt och 2° fel i vågrätningen. Appen skriver bara "utanför riktvärdet" när hela intervallet ligger utanför.
- **Höger och vänster.** Sidorna mäts var för sig och osäkerheterna läggs ihop kvadratiskt. En skillnad lyfts bara fram när den är större än så. I en ren sidobild är konturen från panna till haka densamma från båda håll, så en skillnad där beror oftast på hur huvudet var vridet eller lutat. Kind och öga kan skilja sig på riktigt. Appen mäter alltså inte om käken är sned, det kräver en bild framifrån.
- **Rätt sida.** Näsan pekar åt höger när höger sida visas. Pekar den åt andra hållet varnar appen, men tillåter det eftersom selfies kan vara spegelvända.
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
- **Appens egna antaganden**, utan källa: nästippens lyft (0,1), att halsen står still, hur mycket av rundningen som ligger kvar, hur långt åt sidorna varje rörelse tonar ut, hudens elasticitet och ljusets styrka.
- **Framifrån.** Tio millimeter framåt flyttar huden mindre än en millimeter i en bild framifrån tagen på 1,5 meters avstånd. Det som syns är ljuset. Appen passar in en ungefärlig relief av ansiktet efter punkterna och räknar ut ytans riktning, skuggor och gropar före och efter ändringen. Fotots pixlar multipliceras med kvoten, så hudens färg och struktur är kvar. Käkvinklar, kindben och hakans bredd flyttar även pixlarna i sidled.
- **Ljuset framifrån.** Riktningen läses ur fotot genom att anpassa en matt yta till hudens ljushet. Med det påhittade huvudet, där ljuset är känt, hamnar den rätt på 0,2–0,25 av plattans radie när. Drar man i ljuset räknas hela ansiktet om, men fotots egna skuggor ligger kvar under. Bara det som har kindernas färgton ljussätts, så att bakgrund och hår lämnas orörda.
- **Andelen hud framifrån** kommer från samma `RATIO` som i sidobilden. Reliefens form, fältens utbredning, högdagrarnas styrka och att implantat i sidled bygger lite framåt är appens egna antaganden.
- **Skala framifrån.** Utan eget mått antas 63 mm mellan pupillerna, också en schablon.
- **Skala.** Utan eget mått antas 117 mm mellan näsrot och haktipp. Det är en schablon, inte ett publicerat normvärde.
- **Mittplanet i 3D** är det plan där panna, ögon och näsrot speglas bäst på sig själva. Mun och käke räknas inte in, för det är deras avvikelse som ska mätas.
- **Asymmetri i 3D** är avståndet från varje ställe till den andra sidan, speglad, som medelvärde inom 11 mm från punkten. Osäkerheten (2 mm, käkvinklarna 3 mm) är appens egen uppskattning av skanningens och mittplanets fel och bör granskas.
- **Skala i 3D** tas från filen. Enheten gissas av storleken. Är avståndet näsrot–haktipp inte 85–150 mm räknas skalan om, och det står på kortet.
- **Reglagen i 3D** flyttar hudytan rakt fram, bak eller åt sidan med egna, enklare regler än i fotona. De använder inte andelarna i `RATIO`, och varken näsan eller huden under hakan följer med. Kindreglagen rör aldrig ögat. De säger inget om hur ben, implantat eller mjukdelar beter sig.
- **Kameran i 3D** saknar perspektiv, så att konturen går att jämföra med ett foto taget på avstånd.
- **Barcelona Line** är framtagen för överkäkens framtänder, som inte syns på ett foto. Appen anger därför inget riktvärde för mjukdelarna mot den linjen.

## Att granska före lansering

- Riktvärdena i `REF` och texterna i `js/text.js` bör läsas av en ortodontist eller käkkirurg. Arnett-värdena är hämtade via sekundärkällor och bör kontrolleras mot originalartikeln.
- Andelarna i `RATIO` och länkarna till källorna kommer från sökträffar och sammanfattningar. Artiklarna är inte lästa i original. Låt en käkkirurg granska dem och de egna antagandena ovan.
- Reglagen är testade på den tecknade profilen och en syntetisk 3D-modell (MakeHuman, CC0), inte på riktiga foton eller mot verkliga före- och efterbilder.
- Konturdetekteringen är testad på en tecknad profil, syntetiska konturer och ett 3D-skannat huvud. Den behöver prövas på riktiga foton med olika hudton, skägg, hår och ljus.
- Läget Framifrån är bara testat med det påhittade huvudet, jämfört med samma ändring i 3D. Det behöver prövas på riktiga foton med olika hudton, ljus, skägg och hår.
- 3D-läget är testat med ett påhittat huvud, en riktig ansiktsskanning med hudtextur och en ansiktsmodell. Det behöver prövas med filer direkt från telefonappar, med hår, skägg och ojämna öron, och på en riktig telefon.
- Om appen räknas som medicinteknisk produkt enligt MDR beror på avsedd användning och hur den marknadsförs. Ta reda på det innan den sprids.

Typsnitt: Schibsted Grotesk, SIL Open Font License (`fonts/OFL.txt`).
