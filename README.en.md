# Davis Vantage WeatherLink for Homey

> **Keep using your existing Davis weather station in Homey.** This independent community app provides direct local access through the older generation of **WeatherLink Live gateways**, for example with an existing Vantage Pro2 or Vantage Vue. You can continue using the [official Davis WeatherLink app](https://www.davisinstruments.com/pages/weatherlink-app) and your existing integrations alongside this Homey app. Cloud access uses **WeatherLink Cloud API v2**.

[Nederlandse documentatie](README.md)

## Installation

Requires **Homey Pro with firmware 12.2.0 or later**.

Use the [Homey App Store listing](https://homey.app/a/nl.tieleman.weatherlink/) when the public store version is available. To install a prebuilt package with the [Homey CLI](https://apps.developer.homey.app/the-basics/getting-started), download the `-homey.zip` from [GitHub Releases](https://github.com/matiediep/homey-weatherlink/releases), extract it and run these commands from the directory containing `app.json`:

```sh
homey login
homey select
homey app install --skip-build
```

## Pair a station

- **WeatherLink Live (local)** connects to a gateway on the same network as Homey. Select an automatically discovered gateway or enter its IPv4 address. Each gateway has an adjustable polling interval. The default for new gateways is five minutes.
- **Own weather station (cloud)** connects to WeatherLink Cloud API v2. Enter the v2 API key and secret from your [WeatherLink account](https://www.weatherlink.com/account/) and select a station available to that account. The app polls every five minutes. The freshness of the underlying readings depends on WeatherLink.

Both devices provide Homey sensor readings, Insights and Flow cards. Available readings depend on the connected sensors. Local devices also offer Flow actions for changing the polling interval and temporarily updating wind and rain every three or five seconds.

## Build from source

Use Node.js 22 and the Homey CLI. From the repository root:

```sh
cp .homeycompose/app.json app.json
npm test
homey app validate --level publish
homey app build
```
