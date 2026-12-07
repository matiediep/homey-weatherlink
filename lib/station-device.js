'use strict';

const Homey = require('homey');
const { measurements } = require('./measurements');
const { WeatherLinkError, errorMessage, measurementTitle } = require('./localization');

module.exports = class StationDevice extends Homey.Device {
  onInit() {
    this.stopped = false;
    this.readingUpdates = Promise.resolve();
    this.localizedCapabilities = new Set();
    this.refresh();
  }

  onUninit() {
    this.stopped = true;
    if (this.timer) this.homey.clearTimeout(this.timer);
  }

  scheduleRefresh(delay) {
    if (this.stopped) return;
    if (this.timer) this.homey.clearTimeout(this.timer);
    this.timer = this.homey.setTimeout(() => {
      this.timer = undefined;
      return this.refresh();
    }, delay);
  }

  async refresh() {
    let failed = false;
    try {
      const records = await this.readRecords();
      await this.updateReadings(() => this.fullReadings(records), true);
    } catch (error) {
      failed = true;
      this.flowMeasurements = undefined;
      if (this.stopped) return;
      this.error(error.message);
      await this.setUnavailable(errorMessage(this.homey, error)).catch(this.error);
    } finally {
      this.lastPollFinishedAt = Date.now();
      this.scheduleRefresh(failed ? this.retryInterval : this.pollInterval);
    }
  }

  fullReadings(records) {
    return records;
  }

  updateReadings(getRecords, full = false) {
    const update = this.readingUpdates.then(async () => {
      if (this.stopped || (!full && !this.flowMeasurements)) return;
      const records = getRecords();
      if (!records) return;
      const values = measurements(records);
      if (!Object.values(values).some(value => value !== null)) {
        throw new WeatherLinkError('noMeasurements');
      }

      for (const [capability, value] of Object.entries(values)) {
        if (this.stopped) return;
        if (!this.hasCapability(capability)) {
          if (value === null) continue;
          await this.addCapability(capability);
        }
        if (capability.includes('.') && !this.localizedCapabilities.has(capability)) {
          const title = measurementTitle(capability);
          const current = this.getCapabilityOptions(capability)?.title;
          if (!Object.entries(title).every(([language, text]) => current?.[language] === text)) {
            await this.setCapabilityOptions(capability, { title });
          }
          this.localizedCapabilities.add(capability);
        }
        if (this.getCapabilityValue(capability) !== value) {
          await this.setCapabilityValue(capability, value);
        }
      }

      for (const capability of this.getCapabilities()) {
        if (!(capability in values) && this.getCapabilityValue(capability) != null) {
          await this.setCapabilityValue(capability, null);
        }
      }
      if (full) await this.setAvailable();
      if (this.stopped) return;
      this.snapshot = { measurements: values, sensors: records };
      const previous = this.flowMeasurements;
      this.flowMeasurements = values;
      if (previous) {
        this.homey.app.triggerMeasurementFlows(this, previous, values).catch(error => this.error(error));
      }
    });
    this.readingUpdates = update.catch(() => {});
    return update;
  }
};
