'use strict';

const locales = {
  en: require('../locales/en.json'),
  nl: require('../locales/nl.json'),
  fr: require('../locales/fr.json'),
  de: require('../locales/de.json'),
  es: require('../locales/es.json'),
};

class WeatherLinkError extends Error {
  constructor(key, tokens) {
    super(`errors.${key}`);
    this.tokens = tokens;
  }
}

function errorMessage(homey, error) {
  return error instanceof WeatherLinkError
    ? homey.__(error.message, error.tokens)
    : homey.__('errors.unexpected');
}

function pairingHandler(homey, handle) {
  return async input => {
    try {
      return await handle(input);
    } catch (error) {
      throw new Error(errorMessage(homey, error), { cause: error });
    }
  };
}

function measurementTitle(capability) {
  return Object.fromEntries(Object.keys(locales).map(language =>
    [language, measurementName(capability, language)]));
}

function measurementName(capability, language, withContext = false) {
  const labels = (locales[language] ?? locales.en).measurements;
  const [base, suffix] = capability.split('.');
  const sensor = /(?:^|_)sensor_(\d+)$/.exec(suffix ?? '');
  const qualifier = sensor ? suffix.slice(0, sensor.index) : suffix;
  const baseTitle = labels[base] ?? base;
  const detail = qualifier && labels[qualifier];
  const needsContext = withContext && /^(indoor$|avg_|max_|slot_)/.test(qualifier ?? '');
  const title = detail && needsContext ? `${baseTitle} · ${detail}` : detail || baseTitle;
  return sensor ? `${title} · ${sensor[1]}` : title;
}

module.exports = { WeatherLinkError, errorMessage, pairingHandler, measurementTitle, measurementName };
