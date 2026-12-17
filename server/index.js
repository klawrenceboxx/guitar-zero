// Relay server: pairs one game screen with up to two phones by room code. The first phone gets seat 0 (P1), the second
// seat 1 (P2). Everything a phone sends reaches the screen with `player`, its seat.
import { WebSocketServer } from 'ws';
import os from 'node:os';

const PORT = Number(process.env.WS_PORT ?? 3001);
const WEB_PORT = Number(process.env.WEB_PORT ?? 5173);
const wss = new WebSocketServer({ port: PORT });
const rooms = new Map(); // code -> { screen, seats: [null | { id, ws | null, left }, ...] }
const SEATS = 2;
const KEEP = 15000; // ms a seat waits for a phone that dropped out before somebody else may have it

// Pick the Wi-Fi/Ethernet IP the phone can reach. Skips WSL/Hyper-V/VPN adapters.
// Override with PUBLIC_HOST=192.168.x.x if the QR shows the wrong address.
const lanIp = () => {
  if (process.env.PUBLIC_HOST) return process.env.PUBLIC_HOST;
  const skip = /vethernet|wsl|virtual|vmware|hyper-v|docker|tailscale|zerotier|loopback/i;
  const ips = Object.entries(os.networkInterfaces())
    .filter(([name]) => !skip.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter((n) => n.family === 'IPv4' && !n.internal)
    .map((n) => n.address);
  return ips.find((a) => a.startsWith('192.168.')) ?? ips.find((a) => a.startsWith('10.')) ?? ips[0] ?? 'localhost';
};
const code = () => {
  let c;
  do c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.random() * 24 | 0]).join('');
  while (rooms.has(c));
  return c;
};
const send = (ws, msg) => ws?.readyState === 1 && ws.send(JSON.stringify(msg));

const seated = (room) => room.seats.flatMap((s, i) => (s?.ws ? [i] : []));

// A phone that was here before gets its own seat back: by its id, or after the screen or this server restarted by
// the seat it remembers. Otherwise the first free one. -1 = full.
function findSeat({ seats }, id, wish) {
  const mine = seats.findIndex((s) => s && s.id === id);
  if (mine >= 0) return mine;
  const free = (s) => !s || (!s.ws && Date.now() - s.left > KEEP);
  return (wish === 0 || wish === 1) && free(seats[wish]) ? wish : seats.findIndex(free);
}

// Out of the room. The seat stays reserved for a while.
function leave(ws) {
  const room = rooms.get(ws.room), seat = room?.seats[ws.seat];
  if (seat?.ws !== ws) return;
  Object.assign(seat, { ws: null, left: Date.now() });
  send(room.screen, { t: 'controller-left', player: ws.seat, seats: seated(room) });
}

wss.on('connection', (ws) => {
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', (raw) => {
    let msg; try { msg = JSON.parse(raw); } catch { return; }

    if (msg.t === 'ping') return send(ws, { t: 'pong' }); // a phone that just woke up checks its socket
    if (msg.t === 'host') {
      // A screen that reconnects or reloads asks for its old code, so its phones find it again.
      const c = /^[A-Z]{4}$/.test(msg.code) && !rooms.has(msg.code) ? msg.code : code();
      rooms.set(c, { screen: ws, seats: Array(SEATS).fill(null) });
      ws.room = c; ws.role = 'screen';
      send(ws, { t: 'room', code: c, joinUrl: `https://${lanIp()}:${WEB_PORT}/controller.html?room=${c}` });
      return;
    }
    if (msg.t === 'join') {
      const room = rooms.get(String(msg.code).toUpperCase());
      if (!room) return send(ws, { t: 'error', error: 'Room not found' });
      const c = String(msg.code).toUpperCase(), id = String(msg.id ?? Math.random());
      const seat = findSeat(room, id, msg.seat);
      if (seat < 0) return send(ws, { t: 'error', error: 'Two phones are playing already' });
      const old = room.seats[seat]?.ws;
      if (ws.room) leave(ws); // typed another code, or moved over
      if (old && old !== ws) { old.room = undefined; send(old, { t: 'replaced' }); } // the same phone in another tab
      room.seats[seat] = { id, ws };
      Object.assign(ws, { room: c, role: 'controller', seat });
      send(ws, { t: 'joined', code: c, player: seat });
      send(room.screen, { t: 'controller-joined', player: seat, seats: seated(room) });
      return;
    }
    // Everything else: phone -> screen, screen -> the phone in seat `to`, or both
    const room = rooms.get(ws.room);
    if (!room) return;
    if (ws.role === 'controller') send(room.screen, { ...msg, player: ws.seat, ts: Date.now() });
    else room.seats.forEach((s, i) => (msg.to ?? i) === i && send(s?.ws, msg));
  });

  ws.on('close', () => {
    const room = rooms.get(ws.room);
    if (!room) return;
    if (ws.role === 'screen') {
      room.seats.forEach((s) => send(s?.ws, { t: 'screen-left' }));
      rooms.delete(ws.room);
    } else leave(ws);
  });
});

// Sleeping phones vanish without closing their socket. Drop whoever misses a ping.
setInterval(() => wss.clients.forEach((ws) => {
  if (!ws.alive) return ws.terminate();
  ws.alive = false;
  ws.ping();
}), 10000);

console.log(`WS relay on :${PORT}  |  screen: https://localhost:${WEB_PORT}  |  LAN: https://${lanIp()}:${WEB_PORT}`);
