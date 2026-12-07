'use strict';

const { isIP } = require('node:net');
const { WeatherLinkError } = require('./localization');

const LIVE_BROADCAST_PORT = 22222;

async function getJson(url, headers) {
  let response;
  try {
    response = await fetch(url, {
      headers: { Accept: 'application/json', ...headers },
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    });
  } catch {
    throw new WeatherLinkError('unreachable');
  }
  if (!response.ok) {
    throw new WeatherLinkError('http', { status: response.status });
  }
  try {
    return await response.json();
  } catch {
    throw new WeatherLinkError('invalidResponse');
  }
}

function localAddress(address) {
  const match = /^(\d+\.\d+\.\d+\.\d+)(?::(\d{1,5}))?$/.exec(String(address || '').trim());
  if (!match || isIP(match[1]) !== 4 || (match[2] && (+match[2] < 1 || +match[2] > 65535))) {
    throw new WeatherLinkError('address');
  }
  return match[0];
}

async function liveConditions(address) {
  const payload = await getJson(`http://${localAddress(address)}/v1/current_conditions`);
  if (payload?.error || typeof payload?.data?.did !== 'string' || !Array.isArray(payload.data.conditions)) {
    throw new WeatherLinkError('invalidLocalMeasurements');
  }
  return payload.data;
}

async function startLiveBroadcast(address, duration) {
  const payload = await getJson(`http://${localAddress(address)}/v1/real_time?duration=${duration}`);
  if (payload?.error || payload?.data?.broadcast_port !== LIVE_BROADCAST_PORT) {
    throw new WeatherLinkError('liveBroadcast');
  }
}

function credentials(input) {
  const key = String(input?.key || '').trim();
  const secret = String(input?.secret || '').trim();
  if (!key || !secret) throw new WeatherLinkError('missingCredentials');
  return { key, secret };
}

function cloudRequest(path, access, demo = false) {
  const url = new URL(`https://api.weatherlink.com/v2/${path}`);
  url.searchParams.set('api-key', access.key);
  if (demo) url.searchParams.set('demo', 'true');
  return getJson(url, { 'X-Api-Secret': access.secret });
}

async function cloudStations(access) {
  const payload = await cloudRequest('stations', access);
  if (!Array.isArray(payload?.stations)) throw new WeatherLinkError('invalidStations');
  return payload.stations;
}

async function cloudConditions(stationId, access) {
  // Previously paired demo stations still need the flag when reading measurements.
  const payload = await cloudRequest(`current/${encodeURIComponent(stationId)}`, access, access.demo === true);
  if (!Array.isArray(payload?.sensors)) throw new WeatherLinkError('invalidCloudMeasurements');
  return payload;
}

module.exports = {
  liveConditions, startLiveBroadcast, LIVE_BROADCAST_PORT, credentials, cloudStations, cloudConditions,
};
