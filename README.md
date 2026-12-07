# Davis Vantage WeatherLink voor Homey

> **Je bestaande Davis-weerstation blijven gebruiken in Homey.** Deze onafhankelijke community-app biedt directe lokale uitlezing via de oudere generatie **WeatherLink Live-gateways**, bijvoorbeeld voor een Vantage Pro2 of Vantage Vue die al in gebruik is. Je kunt de [officiële WeatherLink-app van Davis](https://www.davisinstruments.com/pages/weatherlink-app) en je bestaande koppelingen gewoon naast deze Homey-app blijven gebruiken. Voor cloudtoegang gebruikt deze integratie **WeatherLink Cloud API v2**.

[English documentation](README.en.md)

## Installeren

Je hebt een **Homey Pro met firmware 12.2.0 of nieuwer** nodig. Je vindt de app in de [Homey App Store](https://homey.app/a/nl.tieleman.weatherlink/) zodra Athom de openbare versie beschikbaar maakt. Voor ontwikkelaars is er ook een kant-en-klare Homey CLI-build onder [GitHub Releases](https://github.com/matiediep/homey-weatherlink/releases).

Download de `-homey.zip`, pak hem uit en open de map met `app.json` in je terminal. Installeer de [Homey Apps SDK CLI](https://apps.developer.homey.app/the-basics/getting-started), log in als beheerder van je Homey en voer uit:

```sh
homey login
homey select
homey app install --skip-build
```

## Een weerstation toevoegen

Voeg in Homey Pro een apparaat toe onder **Davis Vantage WeatherLink**. Kies **WeatherLink Live (lokaal)** om via Bonjour een gateway te zoeken of een IPv4-adres in te voeren. Je kunt meerdere gevonden gateways tegelijk selecteren. Voor iedere gateway maakt Homey een afzonderlijk apparaat aan, op basis van het unieke apparaat-ID. Homey volgt een IP-wijziging wanneer Bonjour beschikbaar is. Voor nieuwe gateways is het standaardinterval vijf minuten. Onder **Apparaatinstellingen → Uitleesinterval** kun je per gateway 15 of 30 seconden of 1, 2, 5, 10, 15, 30 of 60 minuten kiezen. Bestaande gateways houden hun opgeslagen instelling. Flows zien wijzigingen bij de volgende uitlezing.

Kies **Eigen weerstation (cloud)** om je eigen station via WeatherLink Cloud v2 uit te lezen. Vul de v2 API-key en het API-secret uit je [WeatherLink-account](https://www.weatherlink.com/account) in. Davis geeft de stations terug waartoe de sleutel toegang heeft, waaronder eventueel gedeelde stations. Kies je eigen station uit die lijst. Bij één station staat het alvast geselecteerd. Eerder gekoppelde stations worden als zodanig gemarkeerd.

De cloudkoppeling haalt elke vijf minuten metingen op, met de updatefrequentie die Davis voor het station beschikbaar stelt.

In Homey verschijnt het weerstation als sensorapparaat. Temperatuur, luchtvochtigheid, luchtdruk, wind, windstoten en regen gebruiken de standaard Homey-capabilities. Meetwaarden zoals UV, zonnestraling, dauwpunt, binnenklimaat en extra sondes verschijnen wanneer apparatuur die levert. Het formaat en de ruwe velden van ieder actueel sensorrecord blijven beschikbaar via de app-API. Homey's ingebouwde weerservice heeft geen gedocumenteerde SDK-route om een eigen bron in te stellen.

## Flow-kaarten

Bij beide apparaattypen kun je een beschikbare meting kiezen voor **Een weermeting verandert**, **Een weermeting passeert een grenswaarde** of **Vergelijk een weermeting**. De twee Als-kaarten geven de vorige en huidige waarde mee als tags. Met **Haal de laatste weermeting op** kun je in een Advanced Flow de laatst opgehaalde waarde als tag gebruiken. De keuzelijst toont de eenheid bij metingen met een eenheid. Het batterijalarm gebruikt 0 voor normaal en 1 voor laag. De radio-ontvangststatus gebruikt de Davis-codes 0 (actief ontvangen), 1 (gesynchroniseerd, pakketten gemist) en 2 (zoeken).

**WeatherLink Live (lokaal)** heeft drie extra Dan-kaarten. **Stel het uitleesinterval in** slaat het gewone interval per gateway op. **Start live-updates** doet gedurende 1 tot 60 minuten snellere metingen. Davis stuurt wind- en regengegevens ongeveer om de 2,5 seconden via UDP op het lokale netwerk. Op de Flow-kaart kies je of Homey de laatste wind- en regenmetingen om de 3 of 5 seconden verwerkt. Tijdens die periode leest Homey alle metingen ongeveer om de 10 seconden uit. Zet bij het openen van een dashboard bijvoorbeeld vijf minuten live-updates aan en gebruik **Stop live-updates** bij het sluiten. Zodra de tijd om is of je de stopkaart gebruikt, pakt Homey het opgeslagen interval weer op.

## Ontwikkeling

### Homey-applicatieprofiel voor de cloudkoppeling

De Homey-beheerder koppelt en herstelt eigen WeatherLink-stations in de standaard Homey-wizard. De Homey Pro draait de app doorlopend. De cloud-driver beheert de koppel- en herstelsessies, het cloudapparaat beheert zijn apparaatopslag en de WeatherLink-adapter verzorgt de HTTPS-aanvragen. De gewone cloudopvraging blijft eens per vijf minuten per station. Koppelen en herstellen geven tijdens de aanvraag direct feedback met de bestaande Homey-formulierelementen. Toets de wizard op mobiel en desktop met native formulierbediening en WCAG 2.2 AA als ontwerpdoel. Een gemeten responstijdbudget voor de volledige wizard staat nog open.

De API-key en het API-secret worden één keer ingevoerd. Homey bewaart ze tijdens de koppeling tijdelijk in het geheugen en schrijft ze daarna naar de bestaande apparaatopslag. Het koppelscherm ontvangt alleen metadata en een tijdelijke, eenmalige referentie voor het gekozen station. De referentie vervalt na vijf minuten. Bij onderbreking na het toevoegen kan de beheerder de bestaande herstelroute gebruiken. Een mislukte herstelpoging behoudt de opgeslagen sleutels. De WeatherLink-adapter volgt Davis' vereiste van een API-key in de HTTPS-query en een secret in de aanvraagheader. De toepasselijke beveiligingscontroles richten zich op de ASVS-onderwerpen toegangscontrole, geheimen en veilige foutafhandeling.

Bij een update blijven het apparaat-ID, station-ID, de opgeslagen sleutels, metingen en Flow-koppelingen behouden. Verifieer die overgang op een al gekoppeld station. Test daarnaast koppelen, verlopen of hergebruikte referenties en geldig en ongeldig herstel via de Homey-ingangen.

Gebruik Node.js 22 en de Homey CLI. Kopieer in een nieuwe checkout eenmaal `.homeycompose/app.json` naar `app.json` zodat de CLI de app herkent. Voer daarna `homey app validate --level debug` en `homey app install` uit. De CLI bouwt het manifest vanuit Homey Compose.

Voer `npm test` uit voor de regressietests. Installeer [Gitleaks](https://github.com/gitleaks/gitleaks) en activeer in je checkout `git config --local core.hooksPath .githooks` om commits op sleutels en geheimen te controleren.

- [WeatherLink v2](https://weatherlink.github.io/v2-api/)
- [WeatherLink Live Local API](https://weatherlink.github.io/weatherlink-live-local-api/)
- [Homey-app-API](https://apps.developer.homey.app/advanced/web-api)
