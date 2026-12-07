'use strict';

const StationDevice = require('../../lib/station-device');
const { cloudConditions } = require('../../lib/weatherlink');
const { WeatherLinkError } = require('../../lib/localization');
const { cloudRecords } = require('../../lib/measurements');

module.exports = class CloudDevice extends StationDevice {
  pollInterval = 300_000;
  retryInterval = this.pollInterval;

  async readRecords() {
    const station = this.getData();
    const reference = this.getStoreValue('pairingReference');
    let access = this.getStoreValue('access');
    if (!access) {
      access = this.driver.takePairingAccess(reference, station);
      if (!access) throw new WeatherLinkError('repairCloudAccess');
      await this.setStoreValue('access', access);
    }
    if (reference) {
      await this.unsetStoreValue('pairingReference').catch(() =>
        this.error('Could not clear the WeatherLink pairing reference.'));
    }
    const payload = await cloudConditions(station.stationId, access);
    return cloudRecords(payload);
  }
};
