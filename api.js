'use strict';

function stations(homey) {
  const devices = Object.values(homey.drivers.getDrivers()).flatMap(driver => driver.getDevices());
  return Object.fromEntries(devices.map(device => [
    device.getData().id,
    {
      name: device.getName(),
      available: device.getAvailable() && !!device.snapshot,
      measurements: device.snapshot?.measurements ?? {},
      sensors: device.snapshot?.sensors ?? [],
    },
  ]));
}

module.exports = {
  async getStations({ homey }) {
    return stations(homey);
  },

  async getStation({ homey, params }) {
    const devices = stations(homey);
    if (!Object.hasOwn(devices, params.id)) throw new Error(homey.__('errors.stationNotFound'));
    return devices[params.id];
  },
};
