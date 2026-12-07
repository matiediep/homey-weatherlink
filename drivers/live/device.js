'use strict';

const StationDevice = require('../../lib/station-device');
const { WeatherLinkError } = require('../../lib/localization');
const { liveConditions, startLiveBroadcast } = require('../../lib/weatherlink');
const { localRecords, mergeRapidRecords } = require('../../lib/measurements');

const LIVE_POLL_INTERVAL = 10_000;
const DEFAULT_POLL_INTERVAL = 300_000;
const BROADCAST_LEASE_SECONDS = 15;

function intervalMs(value) {
  const seconds = Number(value);
  return Number.isInteger(seconds) && seconds >= 15 && seconds <= 3600 ? seconds * 1000 : undefined;
}

module.exports = class LiveDevice extends StationDevice {
  onInit() {
    this.normalInterval = intervalMs(this.getSetting('poll_interval')) ?? DEFAULT_POLL_INTERVAL;
    super.onInit();
  }

  onUninit() {
    super.onUninit();
    this.stopLiveUpdates();
  }

  get pollInterval() {
    return this.liveMode?.active ? LIVE_POLL_INTERVAL : this.normalInterval;
  }

  get retryInterval() {
    return this.pollInterval;
  }

  onSettings({ newSettings, changedKeys }) {
    if (!changedKeys.includes('poll_interval')) return;
    this.applyPollingInterval(newSettings.poll_interval);
  }

  async setPollingInterval(seconds) {
    if (!intervalMs(seconds)) throw new WeatherLinkError('pollInterval');
    await this.setSettings({ poll_interval: String(seconds) });
    this.applyPollingInterval(seconds);
  }

  applyPollingInterval(seconds) {
    this.normalInterval = intervalMs(seconds) ?? DEFAULT_POLL_INTERVAL;
    this.reschedulePoll();
  }

  reschedulePoll() {
    if (this.timer) {
      const elapsed = Date.now() - this.lastPollFinishedAt;
      this.scheduleRefresh(Math.max(0, this.pollInterval - elapsed));
    }
  }

  async startLiveUpdates(minutes, seconds) {
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 60) {
      throw new WeatherLinkError('liveDuration');
    }
    if (this.stopped) throw new WeatherLinkError('liveBroadcast');
    const mode = this.liveMode ?? { latest: new Map(), published: new Map() };
    const updateInterval = String(seconds) === '5' ? 5000 : 3000;
    const intervalChanged = mode.updateInterval !== updateInterval;
    mode.updateInterval = updateInterval;
    if (mode.publishTimer && intervalChanged) {
      this.homey.clearTimeout(mode.publishTimer);
      this.scheduleLiveReading(mode);
    }
    mode.expiresAt = Date.now() + minutes * 60_000;
    if (mode.expiryTimer) this.homey.clearTimeout(mode.expiryTimer);
    mode.expiryTimer = this.homey.setTimeout(() => this.stopLiveUpdates(mode), minutes * 60_000);
    if (!this.liveMode) {
      this.liveMode = mode;
      mode.ready = this.openLiveUpdates(mode).catch(error => {
        this.stopLiveUpdates(mode);
        throw error;
      });
    }
    await mode.ready;
  }

  async openLiveUpdates(mode) {
    mode.subscription = this.driver.watchBroadcast(
      this.getData().did,
      (packet, address) => this.receiveBroadcast(mode, packet, address),
      error => this.failLiveUpdates(mode, error),
    );
    await mode.subscription.ready;
    await this.renewBroadcast(mode);
  }

  async renewBroadcast(mode) {
    const remaining = Math.ceil((mode.expiresAt - Date.now()) / 1000);
    if (this.liveMode !== mode || remaining < 1) return;
    const address = this.gatewayAddress();
    mode.address = address?.split(':')[0];
    await startLiveBroadcast(address, Math.min(remaining, BROADCAST_LEASE_SECONDS));
    if (this.liveMode !== mode) return;
    if (!mode.active) {
      mode.active = true;
      this.reschedulePoll();
    }
    mode.renewTimer = this.homey.setTimeout(() =>
      this.renewBroadcast(mode).catch(error => this.failLiveUpdates(mode, error)), LIVE_POLL_INTERVAL);
  }

  failLiveUpdates(mode, error) {
    this.stopLiveUpdates(mode);
    this.error(error);
  }

  stopLiveUpdates(mode = this.liveMode) {
    if (!mode || this.liveMode !== mode) return;
    this.liveMode = undefined;
    if (mode.expiryTimer) this.homey.clearTimeout(mode.expiryTimer);
    if (mode.renewTimer) this.homey.clearTimeout(mode.renewTimer);
    if (mode.publishTimer) this.homey.clearTimeout(mode.publishTimer);
    mode.subscription?.unsubscribe();
    this.reschedulePoll();
  }

  receiveBroadcast(mode, packet, address) {
    if (this.liveMode !== mode || mode.address !== address || !Number.isInteger(packet.ts)
      || !Array.isArray(packet.conditions)) return;
    const receivedAt = Date.now();
    let updated = false;
    for (const record of packet.conditions) {
      if (record?.data_structure_type !== 1 || !Number.isInteger(record.lsid)
        || !Number.isInteger(record.txid) || mode.latest.get(record.lsid)?.ts > packet.ts) continue;
      if (!this.currentRecords?.some(sensor => sensor.lsid === record.lsid && sensor.txid === record.txid)) continue;
      mode.latest.set(record.lsid, { ...record, ts: packet.ts, receivedAt });
      updated = true;
    }
    if (updated && !mode.publishTimer) this.scheduleLiveReading(mode);
  }

  scheduleLiveReading(mode) {
    const now = Date.now();
    const delay = mode.lastPublishedAt === undefined
      ? 0
      : Math.max(0, mode.lastPublishedAt + mode.updateInterval - now);
    mode.publishTimer = this.homey.setTimeout(() => {
      mode.publishTimer = undefined;
      if (this.liveMode !== mode || Date.now() >= mode.expiresAt) return;
      mode.lastPublishedAt = Date.now();
      this.updateReadings(() => {
        if (this.liveMode !== mode || !this.currentRecords) return;
        mode.published = new Map(mode.latest);
        return mergeRapidRecords(this.currentRecords, mode.published);
      }).catch(error => this.error(error));
    }, delay);
  }

  fullReadings(records) {
    this.currentRecords = records;
    return this.liveMode ? mergeRapidRecords(records, this.liveMode.published) : records;
  }

  gatewayAddress() {
    const { did } = this.getData();
    const discoveryId = this.getStoreValue('discoveryId');
    const driver = this.driver;
    const expectedName = `weatherlinklive-${did.slice(-6)}`.toLowerCase();
    const discovered = driver.discovered().find(result =>
      result.id === discoveryId || result.name?.toLowerCase() === expectedName);
    return discovered ? driver.address(discovered) : this.getStoreValue('address');
  }

  async readRecords() {
    const { did } = this.getData();
    const address = this.gatewayAddress();
    const data = await liveConditions(address);
    if (data.did !== did) throw new WeatherLinkError('differentGateway');
    if (address !== this.getStoreValue('address')) await this.setStoreValue('address', address);
    return localRecords(data);
  }
};
