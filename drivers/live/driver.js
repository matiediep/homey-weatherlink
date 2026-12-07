'use strict';

const Homey = require('homey');
const { createSocket } = require('node:dgram');
const { WeatherLinkError, pairingHandler } = require('../../lib/localization');
const { liveConditions, LIVE_BROADCAST_PORT } = require('../../lib/weatherlink');

module.exports = class LiveDriver extends Homey.Driver {
  onInit() {
    const flow = this.homey.flow;
    flow.getActionCard('set_live_poll_interval').registerRunListener(
      pairingHandler(this.homey, ({ device, seconds }) => device.setPollingInterval(seconds)));
    flow.getActionCard('start_live_updates').registerRunListener(
      pairingHandler(this.homey, ({ device, minutes, update_seconds }) =>
        device.startLiveUpdates(minutes, update_seconds)));
    flow.getActionCard('stop_live_updates').registerRunListener(
      async ({ device }) => device.stopLiveUpdates());
  }

  watchBroadcast(did, onPacket, onError) {
    const receiver = this.broadcastReceiver ?? this.openBroadcastReceiver();
    const subscriber = { onPacket, onError };
    receiver.subscribers.set(did, subscriber);
    return {
      ready: receiver.ready,
      unsubscribe: () => {
        if (receiver.subscribers.get(did) === subscriber) receiver.subscribers.delete(did);
        receiver.ready.then(() => {
          if (!receiver.subscribers.size) this.closeBroadcastReceiver(receiver);
        }).catch(() => {});
      },
    };
  }

  openBroadcastReceiver() {
    const socket = createSocket({ type: 'udp4', reuseAddr: true });
    const receiver = { socket, subscribers: new Map() };
    this.broadcastReceiver = receiver;
    receiver.ready = new Promise((resolve, reject) => {
      socket.once('listening', resolve);
      socket.on('error', error => {
        this.error(error);
        const failure = new WeatherLinkError('liveBroadcast');
        reject(failure);
        for (const subscriber of receiver.subscribers.values()) subscriber.onError(failure);
        this.closeBroadcastReceiver(receiver);
      });
    });
    socket.on('message', (message, { address }) => {
      let packet;
      try {
        packet = JSON.parse(message.toString());
      } catch {
        return;
      }
      receiver.subscribers.get(packet?.did)?.onPacket(packet, address);
    });
    socket.bind(LIVE_BROADCAST_PORT);
    return receiver;
  }

  closeBroadcastReceiver(receiver) {
    if (this.broadcastReceiver !== receiver) return;
    this.broadcastReceiver = null;
    receiver.socket.close();
  }

  discovered() {
    return Object.values(this.homey.discovery.getStrategy('weatherlink-live').getDiscoveryResults());
  }

  address(result) {
    return result.port && result.port !== 80 ? `${result.address}:${result.port}` : result.address;
  }

  async deviceAt(address, discoveryId) {
    const { did } = await liveConditions(address);
    return {
      name: `WeatherLink Live · ${did.slice(-6)}`,
      data: { id: `live-${did}`, did },
      store: { address, discoveryId: discoveryId || null },
    };
  }

  onPair(session) {
    let manual;
    session.setHandler('checkAddress', pairingHandler(this.homey, async address => {
      manual = address ? await this.deviceAt(address.trim()) : undefined;
    }));
    session.setHandler('list_devices', pairingHandler(this.homey, async () => {
      const detected = await Promise.allSettled(this.discovered().map(result =>
        this.deviceAt(this.address(result), result.id)));
      const devices = new Map();
      for (const result of detected) {
        if (result.status !== 'fulfilled') continue;
        const device = result.value;
        if (!devices.has(device.data.did)) devices.set(device.data.did, device);
      }
      if (manual && !devices.has(manual.data.did)) devices.set(manual.data.did, manual);
      return [...devices.values()];
    }));
  }

  onRepair(session, device) {
    session.setHandler('checkAddress', pairingHandler(this.homey, async address => {
      const candidate = await this.deviceAt(address.trim());
      if (candidate.data.did !== device.getData().did) throw new WeatherLinkError('originalGateway');
      await device.setStoreValue('address', candidate.store.address);
    }));
  }
};
