'use strict';

const number = Number.isFinite;
const celsius = value => (value - 32) * 5 / 9;
const speed = value => value * 1.609344;
const pressure = value => value * 33.8638866667;
const degrees = value => (value + 360) % 360;
const rainSizes = { 1: 0.254, 2: 0.2, 3: 0.1, 4: 0.0254 };

const fields = [
  ['measure_temperature', ['temp', 'temp_out', 'temp_last'], celsius],
  ['measure_humidity', ['hum', 'hum_out', 'hum_last']],
  ['measure_pressure', ['bar_sea_level', 'bar']],
  ['measure_temperature.indoor', ['temp_in'], celsius],
  ['measure_humidity.indoor', ['hum_in']],
  ['measure_temperature.dew_point', ['dew_point', 'dew_point_out'], celsius],
  ['measure_temperature.dew_point_indoor', ['dew_point_in'], celsius],
  ['measure_temperature.wet_bulb', ['wet_bulb'], celsius],
  ['measure_temperature.heat_index', ['heat_index'], celsius],
  ['measure_temperature.heat_index_indoor', ['heat_index_in'], celsius],
  ['measure_temperature.wind_chill', ['wind_chill'], celsius],
  ['measure_temperature.thw', ['thw_index'], celsius],
  ['measure_temperature.thsw', ['thsw_index'], celsius],
  ['measure_pressure.absolute', ['bar_absolute']],
  ['measure_pressure.trend', ['bar_trend', 'bar_trend_3_hr']],
  ['measure_pressure.offset', ['bar_offset']],
  ['measure_wind_strength', ['wind_speed_last', 'wind_speed'], speed],
  ['measure_wind_angle', ['wind_dir_last', 'wind_dir'], degrees],
  ['measure_gust_strength', ['wind_speed_hi_last_10_min', 'wind_speed_hi_last_2_min'], speed],
  ['measure_gust_angle', ['wind_dir_at_hi_speed_last_10_min', 'wind_dir_at_hi_speed_last_2_min'], degrees],
  ['measure_ultraviolet', ['uv_index']],
  ['measure_solar_radiation', ['solar_rad', 'solar_rad_last']],
  ['alarm_battery', ['trans_battery_flag'], value => value === 1],
  ['measure_weatherlink_receiver', ['rx_state']],
  ['measure_weatherlink_rain_start', ['rain_storm_start_at'], value => value > 0 ? value : null],
];
for (const minutes of [1, 2, 10]) {
  fields.push(
    [`measure_wind_strength.avg_${minutes}m`, [`wind_speed_avg_last_${minutes}_min`], speed],
    [`measure_wind_angle.avg_${minutes}m`, [`wind_dir_scalar_avg_last_${minutes}_min`], degrees],
  );
}
for (const minutes of [2, 10]) {
  fields.push(
    [`measure_gust_strength.max_${minutes}m`, [`wind_speed_hi_last_${minutes}_min`], speed],
    [`measure_gust_angle.max_${minutes}m`, [`wind_dir_at_hi_speed_last_${minutes}_min`], degrees],
  );
}
for (const slot of [1, 2, 3, 4]) {
  fields.push(
    [`measure_temperature.soil_${slot}`, [`temp_${slot}`, `temp_last_${slot}`], celsius],
    [`measure_soil_tension.slot_${slot}`, [`moist_soil_${slot}`, `moist_soil_last_${slot}`]],
  );
}
for (const slot of [1, 2]) {
  fields.push([`measure_leaf_wetness.slot_${slot}`, [`wet_leaf_${slot}`, `wet_leaf_last_${slot}`]]);
}

const rainFields = {
  measure_rain: 'rainfall_daily',
  'measure_rain.last_15m': 'rainfall_last_15_min',
  'measure_rain.last_hour': 'rainfall_last_60_min',
  'measure_rain.last_24h': 'rainfall_last_24_hr',
  'measure_rain.month': 'rainfall_monthly',
  'measure_rain.year': 'rainfall_year',
  'measure_rain.storm': 'rain_storm',
  'measure_rain.last_storm': 'rain_storm_last',
  measure_rain_intensity: 'rain_rate_last',
  'measure_rain_intensity.peak': 'rain_rate_hi',
  'measure_rain_intensity.peak_15m': 'rain_rate_hi_last_15_min',
};

function rainMm(record, key) {
  if (number(record[`${key}_mm`])) return record[`${key}_mm`];
  if (number(record[`${key}_in`])) return record[`${key}_in`] * 25.4;
  const count = record[`${key}_clicks`] ?? record[key];
  const size = rainSizes[record.rain_size];
  return number(count) && size ? count * size : undefined;
}

function localRecords(data) {
  return data.conditions.map(record => ({ ...record, ts: data.ts }));
}

const rapidWindFields = [
  'wind_speed_last', 'wind_dir_last', 'wind_speed_hi_last_10_min', 'wind_dir_at_hi_speed_last_10_min',
];
const rapidRainFields = {
  rain_rate_last: 'rain_rate_last',
  rain_15_min: 'rainfall_last_15_min',
  rain_60_min: 'rainfall_last_60_min',
  rain_24_hr: 'rainfall_last_24_hr',
  rain_storm: 'rain_storm',
  rain_storm_start_at: 'rain_storm_start_at',
  rainfall_daily: 'rainfall_daily',
  rainfall_monthly: 'rainfall_monthly',
  rainfall_year: 'rainfall_year',
};

function mergeRapidRecords(records, latest, now = Date.now()) {
  return records.map(record => {
    const rapid = latest.get(record.lsid);
    if (!rapid || rapid.txid !== record.txid || now - rapid.receivedAt > 7500) return record;

    const merged = { ...record, rapid_ts: rapid.ts };
    for (const field of rapidWindFields) {
      if (number(rapid[field])) merged[field] = rapid[field];
    }
    if (Object.hasOwn(rainSizes, rapid.rain_size)) {
      merged.rain_size = rapid.rain_size;
      for (const [source, target] of Object.entries(rapidRainFields)) {
        if (!number(rapid[source]) && rapid[source] !== null) continue;
        if (target !== 'rain_storm_start_at') {
          delete merged[`${target}_mm`];
          delete merged[`${target}_in`];
          delete merged[`${target}_clicks`];
        }
        merged[target] = rapid[source];
      }
    }
    return merged;
  });
}

function cloudRecords(data) {
  return data.sensors.flatMap(sensor => {
    const record = (sensor.data || []).reduce((latest, item) =>
      latest && latest.ts >= item.ts ? latest : item, null);
    return record ? [{ ...record, lsid: sensor.lsid, sensor_type: sensor.sensor_type,
      data_structure_type: sensor.data_structure_type }] : [];
  });
}

function measurements(records) {
  const values = {};
  const declared = new Set();

  function save(capability, record, value) {
    if (value === undefined) return;
    if (!declared.has(capability)) {
      declared.add(capability);
      values[capability] = value;
      return;
    }
    const [base, suffix] = capability.split('.');
    const sensor = record.lsid ?? record.txid ?? record.tx_id;
    if (sensor != null) values[`${base}.${suffix ? `${suffix}_` : ''}sensor_${sensor}`] = value;
  }

  for (const record of [...records].sort((a, b) =>
    (a.txid ?? a.tx_id ?? 100) - (b.txid ?? b.tx_id ?? 100) || (a.lsid ?? 0) - (b.lsid ?? 0))) {
    for (const [capability, aliases, convert = value => value] of fields) {
      const field = aliases.find(key => number(record[key])) ?? aliases.find(key => key in record);
      if (field && record[field] === null) save(capability, record, null);
      if (!field || !number(record[field])) continue;
      const value = convert(record[field]);
      save(capability, record, capability.startsWith('measure_pressure') ? pressure(value) : value);
    }
    for (const [capability, key] of Object.entries(rainFields)) {
      const value = rainMm(record, key);
      const reported = [key, `${key}_mm`, `${key}_in`, `${key}_clicks`].some(field => field in record);
      if (reported) save(capability, record, value ?? null);
    }
  }
  return values;
}

module.exports = { cloudRecords, localRecords, measurements, mergeRapidRecords };
