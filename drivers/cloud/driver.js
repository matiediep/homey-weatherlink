'use strict';

const Homey = require('homey');
const { randomUUID } = require('node:crypto');
const { WeatherLinkError, pairingHandler } = require('../../lib/localization');
const { credentials, cloudStations, cloudConditions } = require('../../lib/weatherlink');
const { cloudRecords, measurements } = require('../../lib/measurements');

const PAIRING_TTL_MS = 5 * 60_000;

module.exports = class CloudDriver extends Homey.Driver {
  pendingPairings = new Map();

  onPair(session) {
    let attempt;
    session.setHandler('disconnect', () => { attempt = undefined; });
    session.setHandler('checkCredentials', pairingHandler(this.homey, async input => {
      if (attempt?.reference) this.deletePairing(attempt.reference);
      const current = {};
      attempt = current;
      const candidate = credentials(input);
      const stations = await cloudStations(candidate);
      if (attempt !== current) return;
      current.choices = stations.flatMap(station => {
        const stationId = station.station_id_uuid || station.station_id;
        if (!stationId) return [];
        const id = `cloud-${stationId}`;
        return [{
          id,
          stationId,
          name: station.station_name || `WeatherLink · ${stationId}`,
        }];
      }).sort((a, b) => a.name.localeCompare(b.name));
      current.access = candidate;
    }));
    session.setHandler('stationChoices', () => {
      const pairedIds = new Set(this.getDevices().map(device => device.getData().id));
      return (attempt?.choices ?? []).map(({ id, name }) => ({ id, name, paired: pairedIds.has(id) }));
    });
    session.setHandler('selectedStation', pairingHandler(this.homey, async id => {
      const selected = attempt?.choices?.find(station => station.id === id);
      if (!selected || this.getDevices().some(device => device.getData().id === id)) {
        throw new WeatherLinkError('selectStation');
      }
      if (attempt.reference) this.deletePairing(attempt.reference);
      const reference = randomUUID();
      const timer = this.homey.setTimeout(() => this.deletePairing(reference), PAIRING_TTL_MS);
      this.pendingPairings.set(reference, {
        id: selected.id, stationId: selected.stationId, access: attempt.access,
        expiresAt: Date.now() + PAIRING_TTL_MS, timer,
      });
      attempt.reference = reference;
      return {
        name: selected.name,
        data: { id: selected.id, stationId: selected.stationId },
        store: { pairingReference: reference },
      };
    }));
  }

  deletePairing(reference) {
    const pending = this.pendingPairings.get(reference);
    if (!pending) return;
    this.homey.clearTimeout(pending.timer);
    this.pendingPairings.delete(reference);
  }

  takePairingAccess(reference, { id, stationId }) {
    const pending = this.pendingPairings.get(reference);
    if (!pending) return;
    if (pending.expiresAt <= Date.now()) {
      this.deletePairing(reference);
      return;
    }
    if (pending.id !== id || pending.stationId !== stationId) return;
    this.deletePairing(reference);
    return pending.access;
  }

  onRepair(session, device) {
    session.setHandler('checkCredentials', pairingHandler(this.homey, async input => {
      const access = credentials(input);
      if (device.getStoreValue('access')?.demo === true) access.demo = true;
      const payload = await cloudConditions(device.getData().stationId, access);
      if (!Object.values(measurements(cloudRecords(payload))).some(value => value !== null)) {
        throw new WeatherLinkError('noMeasurements');
      }
      await device.setStoreValue('access', access);
    }));
  }
};
