'use strict';
const crypto = require('node:crypto');
const { AccessToken, RoomServiceClient, TrackSource } = require('livekit-server-sdk');

function createLiveKitShare(env = process.env) {
  const url = String(env.LIVEKIT_URL || '').trim();
  const key = String(env.LIVEKIT_API_KEY || '').trim();
  const secret = String(env.LIVEKIT_API_SECRET || '').trim();
  const enabled = env.LIVEKIT_ENABLED !== 'false' && /^wss:\/\/[a-z0-9.-]+(?::\d+)?\/?$/i.test(url) && !!key && !!secret;
  const svc = enabled ? new RoomServiceClient(url.replace(/^wss:/, 'https:'), key, secret, { timeout: 5 }) : null;
  return {
    enabled,
    newRoom: () => 'cs-screen-' + crypto.randomBytes(16).toString('hex'),
    async token(room, id, publish) {
      if (!enabled || !/^cs-screen-[a-f0-9]{32}$/.test(room) || !id) throw Error('LiveKit indisponível');
      const access = new AccessToken(key, secret, { identity: id, ttl: '2m' });
      access.addGrant({ roomJoin:true, room, canPublish:publish, canSubscribe:!publish, canPublishData:false, ...(publish ? {canPublishSources:[TrackSource.SCREEN_SHARE,TrackSource.SCREEN_SHARE_AUDIO]} : {}) });
      return { url, token: await access.toJwt() };
    },
    end(room) { if (svc && room) svc.deleteRoom(room).catch(() => {}); },
    remove(room, id) { if (svc && room) svc.removeParticipant(room,id).catch(() => {}); }
  };
}
module.exports = { createLiveKitShare };
