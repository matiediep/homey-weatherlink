'use strict';

const assert = require('node:assert/strict');
const Module = require('node:module');
const { test } = require('node:test');

const originalLoad = Module._load;
Module._load = function (id, ...args) {
  return id === 'homey' ? { Driver: class {}, Device: class {} } : originalLoad.call(this, id, ...args);
};
const CloudDriver = require('../drivers/cloud/driver');
const CloudDevice = require('../drivers/cloud/device');
Module._load = originalLoad;

const sampleAccess = { key: 'example-identifier', secret: 'example-secret' };
const sampleStation = { id: 'cloud-123', stationId: 123 };
const stationList = { stations: [{ station_id: 123, station_name: 'Example station' }] };
const currentReadings = { sensors: [{ lsid: 5, data: [{ ts: 1, temp: 68 }] }] };

function createDriver() {
  const timers = new Map();
  const driver = new CloudDriver();
  driver.homey = {
    __: key => key,
    setTimeout: (callback, ms) => {
      const timer = Symbol();
      timers.set(timer, { callback, ms });
      return timer;
    },
    clearTimeout: timer => timers.delete(timer),
  };
  return { driver, timers };
}

function handlersFor(driver, kind, device) {
  const handlers = new Map();
  driver[kind]({ setHandler: (name, handler) => handlers.set(name, handler) }, device);
  return handlers;
}

function deviceFor(driver, initialStore, data = sampleStation) {
  const store = new Map(Object.entries(initialStore));
  const device = Object.assign(new CloudDevice(), {
    driver, getData: () => data, getStoreValue: key => store.get(key),
    setStoreValue: async (key, value) => { store.set(key, value); },
    unsetStoreValue: async key => { store.delete(key); },
  });
  return { device, store };
}

function mockWeatherLink(t) {
  return t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.hostname, 'api.weatherlink.com');
    if (options.headers['X-Api-Secret'] === 'example-invalid') return { ok: false, status: 401 };
    return {
      ok: true,
      json: async () => url.pathname === '/v2/stations' ? stationList : currentReadings,
    };
  });
}

test('pairing only returns a station-bound reference and consumes it on first read', async t => {
  const fetch = mockWeatherLink(t);
  const { driver, timers } = createDriver();
  driver.getDevices = () => [];
  const handlers = handlersFor(driver, 'onPair');

  assert.equal(await handlers.get('checkCredentials')({ ...sampleAccess, demo: true }), undefined);
  assert.equal(fetch.mock.calls[0].arguments[0].searchParams.has('demo'), false);
  assert.deepEqual(await handlers.get('stationChoices')(), [{
    id: 'cloud-123', name: 'Example station', paired: false,
  }]);
  const result = await handlers.get('selectedStation')('cloud-123');
  assert.deepEqual(result.data, sampleStation);
  assert.deepEqual(Object.keys(result.store), ['pairingReference']);
  for (const secret of [sampleAccess.key, sampleAccess.secret]) {
    assert.equal(JSON.stringify(result).includes(secret), false);
  }
  await handlers.get('disconnect')();
  const wrongStation = deviceFor(driver, result.store, { ...sampleStation, stationId: 999 }).device;
  await assert.rejects(wrongStation.readRecords(), /repairCloudAccess/);
  const { device, store } = deviceFor(driver, result.store);
  assert.equal((await device.readRecords())[0].temp, 68);
  assert.deepEqual(store.get('access'), sampleAccess);
  assert.equal(store.has('pairingReference'), false);
  assert.equal((await device.readRecords())[0].temp, 68);
  assert.equal(timers.size, 0);
  await assert.rejects(deviceFor(driver, result.store).device.readRecords(), /repairCloudAccess/);
});

test('repair preserves the demo flag only for an existing demo device', async t => {
  const fetch = mockWeatherLink(t);
  const { driver } = createDriver();
  const { device, store } = deviceFor(driver, { access: { ...sampleAccess, demo: true } });
  const handlers = handlersFor(driver, 'onRepair', device);

  const replacement = { ...sampleAccess, secret: 'example-replacement' };
  await handlers.get('checkCredentials')(replacement);
  assert.deepEqual(store.get('access'), { ...replacement, demo: true });
  await device.readRecords();
  assert.ok(fetch.mock.calls.every(call => call.arguments[0].searchParams.get('demo') === 'true'));
});

test('expired references and stations paired during selection are rejected', async t => {
  mockWeatherLink(t);
  const { driver, timers } = createDriver();
  const devices = [];
  driver.getDevices = () => devices;
  const handlers = handlersFor(driver, 'onPair');
  await handlers.get('checkCredentials')(sampleAccess);
  const pending = await handlers.get('selectedStation')('cloud-123');
  const [expiry] = timers.values();
  assert.equal(expiry.ms, 300000);
  expiry.callback();
  await assert.rejects(deviceFor(driver, pending.store).device.readRecords(), /repairCloudAccess/);
  devices.push({ getData: () => sampleStation });
  assert.equal((await handlers.get('stationChoices')())[0].paired, true);
  await assert.rejects(handlers.get('selectedStation')('cloud-123'), /selectStation/);
});

test('an existing station is read with its stored access and can be repaired in place', async t => {
  const fetch = mockWeatherLink(t);
  const { driver } = createDriver();
  const { device, store } = deviceFor(driver, { access: sampleAccess });
  const handlers = handlersFor(driver, 'onRepair', device);

  assert.equal((await device.readRecords())[0].temp, 68);
  await assert.rejects(handlers.get('checkCredentials')({ ...sampleAccess, secret: 'example-invalid' }),
    /errors.http/);
  assert.equal(store.get('access'), sampleAccess);
  const replacement = { ...sampleAccess, secret: 'example-replacement' };
  assert.equal(await handlers.get('checkCredentials')(replacement), undefined);
  assert.deepEqual(store.get('access'), replacement);
  assert.deepEqual(device.getData(), sampleStation);
  assert.equal((await device.readRecords())[0].temp, 68);
  assert.equal(fetch.mock.calls.at(-1).arguments[1].headers['X-Api-Secret'], replacement.secret);
});
