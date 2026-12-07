'use strict';

const Homey = require('homey');
const { measurementName } = require('./lib/localization');

const units = {
  measure_temperature: '°C',
  measure_humidity: '%',
  measure_pressure: 'hPa',
  measure_wind_strength: 'km/h',
  measure_wind_angle: '°',
  measure_gust_strength: 'km/h',
  measure_gust_angle: '°',
  measure_rain: 'mm',
  measure_rain_intensity: 'mm/h',
  measure_solar_radiation: 'W/m²',
  measure_soil_tension: 'cbar',
  measure_weatherlink_receiver: '0–2',
  measure_weatherlink_rain_start: 'Unix s',
  alarm_battery: '0/1',
};

function numericValue(value) {
  if (typeof value === 'boolean') return Number(value);
  if (Number.isFinite(value)) return Number(value.toFixed(8));
  return undefined;
}

function compare(value, { comparison, threshold }) {
  return comparison === 'above' ? value > threshold : value < threshold;
}

module.exports = class WeatherLinkApp extends Homey.App {
  onInit() {
    const changed = this.homey.flow.getDeviceTriggerCard('measurement_changed');
    const crossed = this.homey.flow.getDeviceTriggerCard('measurement_crossed');
    const comparison = this.homey.flow.getConditionCard('measurement_compare');
    const read = this.homey.flow.getActionCard('measurement_read');
    this.measurementTriggers = [changed, crossed];

    for (const card of [changed, crossed, comparison, read]) {
      card.registerArgumentAutocompleteListener('measurement', (query, { device }) =>
        this.measurementChoices(device, query));
    }

    changed.registerRunListener(async (args, state) => args.measurement?.id === state?.id && !!state?.id);
    crossed.registerRunListener(async (args, state) =>
      !!state?.id && args.measurement?.id === state.id
      && !compare(state.previous, args) && compare(state.value, args));
    comparison.registerRunListener(async args => compare(this.flowValue(args), args));
    read.registerRunListener(async args => ({ value: this.flowValue(args) }));
  }

  async measurementChoices(device, query) {
    const language = this.homey.i18n.getLanguage();
    const normalize = text => text.toLocaleLowerCase(language)
      .normalize('NFD').replace(/\p{Diacritic}/gu, '');
    const search = normalize(query.trim());
    return (device?.getCapabilities() ?? [])
      .filter(id => Number.isFinite(numericValue(device.getCapabilityValue(id))))
      .map(id => {
        const unit = units[id.split('.')[0]];
        const title = measurementName(id, language, true);
        return { id, name: unit ? `${title} (${unit})` : title };
      })
      .filter(({ name }) => normalize(name).includes(search))
      .sort((a, b) => a.name.localeCompare(b.name, language, { numeric: true }));
  }

  flowValue({ device, measurement }) {
    const value = numericValue(device.flowMeasurements?.[measurement.id]);
    if (!Number.isFinite(value)) throw new Error(this.homey.__('errors.noMeasurements'));
    return value;
  }

  async triggerMeasurementFlows(device, previous, current) {
    const changes = new Map();
    for (const [id, reading] of Object.entries(current)) {
      const value = numericValue(reading);
      const oldValue = numericValue(previous[id]);
      if (Number.isFinite(value) && Number.isFinite(oldValue) && value !== oldValue) {
        changes.set(id, { previous: oldValue, value });
      }
    }
    if (!changes.size) return;

    await Promise.all(this.measurementTriggers.map(async card => {
      const argumentsInUse = await card.getArgumentValues(device);
      const measurementsInUse = new Set(argumentsInUse.map(args => args.measurement?.id));
      for (const id of measurementsInUse) {
        const change = changes.get(id);
        if (change && !device.stopped) {
          await card.trigger(device, change, { id, ...change }).catch(error => this.error(error));
        }
      }
    }));
  }
};
