# Homey WeatherLink — AI-werkinstructies

Gebruik de [gedeelde software-ontwerprichtlijnen](ontwerprichtlijnen/README.md) bij werk in dit project. Volg bij vragen buiten dit project de [afspraak over projectgrenzen](ontwerprichtlijnen/AI-werkinstructies.md#vragen-buiten-het-project). Volg vóór verzending van een antwoord de [afspraak over heldere antwoorden](ontwerprichtlijnen/AI-werkinstructies.md#heldere-antwoorden).

Volg bij een bugmelding, onverwacht gedrag of een vraag naar de oorzaak het [stappenplan voor diagnose en herstel](ontwerprichtlijnen/AI-werkinstructies.md#van-bugmelding-naar-oorzaak-en-herstel).

Bepaal vóór implementatie voor welke gevallen de oplossing geldt. Volg de afspraak over [één oplossing voor vergelijkbare gevallen](ontwerprichtlijnen/AI-werkinstructies.md#eén-oplossing-voor-vergelijkbare-gevallen).

Laat tijdens tests alle instellingen van het hostbesturingssysteem ongemoeid. Gebruik de Windows-VM van Mathijs in Parallels uitsluitend voor de [controle van definitieve Windows-releasepakketten](ontwerprichtlijnen/README-teststrategie.md#windows-releasecontrole-in-parallels).

Open vóór ontwerp, implementatie of review de toepasselijke richtlijnen. Gebruik het lokale applicatieprofiel. Als een relevant profiel ontbreekt, volg de vaste vragen in de richtlijnen en stem de open punten af.

- [Codeontwerp](ontwerprichtlijnen/README-codeontwerp.md) voor wijzigingen aan code, ontwerpkeuzes en de optimalisatiecheck na implementatie.
- [Databaseontwerp](ontwerprichtlijnen/README-databaseontwerp.md) voor persistente opslag, gegevenswijzigingen, queries en migraties.
- Gebruik bij nieuwe of gewijzigde gegevenspaden de [ontwerpcheck voor prestaties en herstel](ontwerprichtlijnen/README-codeontwerp.md#ontwerpcheck-voor-prestaties-en-herstel) en verifieer de gekozen aanpak na implementatie.
- [UI-ontwerp](ontwerprichtlijnen/README-ui-ontwerp.md) voor UI, instellingen, bediening, media en gegevens die de interface ophaalt.
- [Documenteren](ontwerprichtlijnen/README-documenteren.md) voor naamgeving, korte codedocumentatie en het vastleggen van ontwerpbesluiten.
- [Beveiliging](ontwerprichtlijnen/README-beveiliging.md) voor het toepassingsprofiel, de beveiligingscontrole en geheimen in Git.

Gebruik de normale applicatieroute voor gegevenswijzigingen. Voor [geïsoleerde lokale SQL-proeven](ontwerprichtlijnen/README-databaseontwerp.md#gegevens-wijzigen-via-de-applicatie) binnen de opdracht is geen apart akkoord nodig. Vraag voor overige rechtstreekse databasewijzigingen vooraf expliciet akkoord. Controleer vóór een eventuele commit de selectie en het commitbericht op geheimen. Volg voor builds, installatie en publicatie de projectafspraken.
