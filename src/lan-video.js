import {createVideoBudget} from './lan-video-budget.js';
import {t} from './i18n.js';

// One send-only camera per remote seat. No desktop, microphone, public STUN
// service or media relay. Signalling uses the existing room socket.
const peer = () => new RTCPeerConnection({iceServers: []});

// Chromium otherwise starts at a WAN bitrate and can downscale the first
// camera to 540p even on loopback. These are estimates in kbit/s, not a
// mandatory minimum. The sender's per-camera cap and congestion control apply.
export function lanVideoAnswer(sdp) {
  for (const [, pt] of sdp.matchAll(/^a=rtpmap:(\d+) (?:H264|VP8)\/90000\b/gmi)) {
    const prefix = 'a=fmtp:' + pt + ' ';
    const hints = 'x-google-start-bitrate=32000;x-google-max-bitrate=96000';
    if (sdp.includes(prefix)) sdp = sdp.replace(prefix, prefix + hints + ';');
    else sdp = sdp.replace(new RegExp('^a=rtpmap:' + pt + ' .*', 'm'), line => line + '\r\n' + prefix + hints);
  }
  return sdp;
}

async function localDescription(pc) {
  await pc.setLocalDescription();
  if (pc.iceGatheringState !== 'complete') await new Promise(resolve => {
    const finish = () => {
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', changed);
      resolve();
    };
    const changed = () => { if (pc.iceGatheringState === 'complete') finish(); };
    const timer = setTimeout(finish, 1800);
    pc.addEventListener('icegatheringstatechange', changed);
  });
  return pc.localDescription?.sdp;
}

export function sendView(session, id, canvas) {
  const [track] = canvas.captureStream(0).getVideoTracks();
  const pc = peer();
  const budget = createVideoBudget();
  track.contentHint = 'motion';
  let closed = false, sender, previous, playback, sampling = false;
  function close(failed = false) {
    if (closed) return;
    closed = true;
    if (failed) session.signal(id, 'stop');
    track.stop();
    pc.close();
  }
  async function offer() {
    const transceiver = pc.addTransceiver(track, {
      direction: 'sendonly', sendEncodings: [{maxBitrate: budget.profile.mbps * 1e6, maxFramerate: 60}],
    });
    sender = transceiver.sender;
    // Prefer the common hardware codec. Keep VP8 available for browsers
    // without it, and leave ample space in the 4 KiB signalling envelope.
    const codecs = RTCRtpSender.getCapabilities('video')?.codecs ?? [];
    const h264 = codecs.find(c => c.mimeType === 'video/H264' && c.sdpFmtpLine?.includes('packetization-mode=1'));
    const vp8 = codecs.find(c => c.mimeType === 'video/VP8');
    const preferred = [h264, vp8, codecs.find(c => c.mimeType === 'video/rtx')].filter(Boolean);
    if (h264 || vp8) transceiver.setCodecPreferences?.(preferred);
    const sdp = await localDescription(pc);
    if (!closed && (!sdp || !session.signal(id, 'offer', sdp))) close(true);
  }
  async function sample(hostRatio, warming) {
    if (sampling || pc.connectionState !== 'connected') return;
    sampling = true;
    try {
      const stats = await sender.getStats();
      const r = [...stats.values()].find(s => s.type === 'outbound-rtp' && s.kind === 'video');
      if (closed || !r?.framesEncoded) return;
      const last = previous;
      previous = r;
      if (warming || !last || r.id !== last.id || r.timestamp <= last.timestamp) return;
      const frames = r.framesEncoded - last.framesEncoded;
      const before = budget.profile;
      const pair = stats.get(stats.get(r.transportId)?.selectedCandidatePairId);
      budget.sample({
        hostRatio, encodedFps: 1000 * frames / (r.timestamp - last.timestamp),
        encodeMs: 1000 * (r.totalEncodeTime - last.totalEncodeTime) / Math.max(1, frames) || 0,
        queueMs: 1000 * (r.totalPacketSendDelay - last.totalPacketSendDelay) / Math.max(1, r.packetsSent - last.packetsSent) || 0,
        availableMbps: (pair?.availableOutgoingBitrate ?? r.targetBitrate) / 1e6 || undefined,
        limited: r.qualityLimitationReason === 'cpu' || (r.frameWidth > 0 && r.frameWidth < before.width * .9),
        playback: playback && performance.now() - playback.at < 2500 ? playback : null,
      });
      if (budget.profile === before) return;
      const params = sender.getParameters();
      params.encodings[0].maxBitrate = budget.profile.mbps * 1e6;
      await sender.setParameters(params);
    } catch {
      // Stats and live bitrate updates are optional. Keep the working track.
    } finally { sampling = false; }
  }
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed') close(true);
  };
  offer().catch(() => close(true));
  return {
    close, sample,
    get profile() { return budget.profile; },
    get ready() { return pc.connectionState === 'connected'; },
    submit() { track.requestFrame(); },
    receive({kind, sdp, fps, qhd}) {
      if (kind === 'stop') return close();
      if (kind === 'playback') playback = {fps, qhd, at: performance.now()};
      if (kind === 'answer' && pc.signalingState === 'have-local-offer') {
        pc.setRemoteDescription({type: 'answer', sdp: lanVideoAnswer(sdp)}).catch(() => close(true));
      }
    },
  };
}

export function receiveView(session, fallback, styles) {
  const video = document.createElement('video');
  video.autoplay = video.muted = video.playsInline = true;
  video.setAttribute('aria-label', t('main.videoAria'));
  let pc, match, timer, lastFrame, frames = 0, started = 0, fps = 0;
  function close() {
    clearInterval(timer);
    pc?.close();
    pc = null;
    video.srcObject = null;
    match = undefined;
    frames = fps = 0;
  }
  function failed() {
    if (!match) return;
    fallback();
  }
  video.addEventListener('error', failed);
  function follow(room) {
    const active = room?.phase === 'playing' && room.players.some(p => p.id === session.id && p.ready);
    if (!active || room.matchId !== match) close();
    if (!active || match) return;
    match = room.matchId;
    started = lastFrame = performance.now();
    let previous = 0;
    timer = setInterval(() => {
      const now = performance.now();
      const quality = video.getVideoPlaybackQuality();
      const count = quality.totalVideoFrames - quality.droppedVideoFrames;
      if (document.hidden || session.room?.paused || count !== previous) lastFrame = now;
      else if (now - lastFrame > (count ? 5000 : 15000)) return failed();
      frames += Math.max(0, count - previous);
      previous = count;
      if (now - started >= 900) {
        fps = frames * 1000 / (now - started);
        if (count && !document.hidden && !session.room?.paused) {
          const qhd = Math.min(innerWidth * 9 / 16, innerHeight) * devicePixelRatio > 1080;
          session.signal(session.room.hostId, 'playback', {fps: Math.round(fps), qhd});
        }
        frames = 0;
        started = now;
      }
    }, 500);
  }
  session.onVideo(async ({kind, from, sdp}) => {
    if (!match || from !== session.room?.hostId) return;
    if (kind === 'stop') return failed();
    if (kind !== 'offer') return;
    pc?.close();
    const next = pc = peer();
    next.ontrack = ({track, receiver}) => {
      if (next !== pc || track.kind !== 'video') return;
      if ('jitterBufferTarget' in receiver) receiver.jitterBufferTarget = 0;
      video.srcObject = new MediaStream([track]);
      video.play().catch(() => { if (next === pc) failed(); });
    };
    next.onconnectionstatechange = () => {
      if (pc === next && next.connectionState === 'failed') failed();
    };
    try {
      await next.setRemoteDescription({type: 'offer', sdp});
      const answer = await localDescription(next);
      if (pc === next) session.signal(from, 'styles', styles);
      if (pc === next && (!answer || !session.signal(from, 'answer', answer))) failed();
    } catch { if (pc === next) failed(); }
  });
  const unsubscribe = session.onRoomChange(follow);
  follow(session.room);
  window.addEventListener('pagehide', close);
  return {
    video, get fps() { return fps; },
    dispose() {
      unsubscribe();
      session.onVideo(null);
      window.removeEventListener('pagehide', close);
      video.removeEventListener('error', failed);
      close();
      video.remove();
    },
  };
}
