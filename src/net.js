// WebSocket to the relay, through the page's own address (Vite proxies /ws), so https pages use wss.
// Reconnects by itself. onOpen runs on every (re)connect: say hello there. onClose(tries) runs on every drop.
export function connect(onMessage, { onOpen, onClose } = {}) {
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
  let ws = null, retry = 0, tries = 0, pongTimer = 0;

  function open() {
    clearTimeout(retry);
    const mine = ws = new WebSocket(url);
    mine.onopen = () => { tries = 0; onOpen?.(); };
    mine.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.t === 'pong') return clearTimeout(pongTimer);
      onMessage(msg);
    };
    mine.onclose = () => drop(mine);
  }
  function drop(dead) {
    if (dead !== ws) return; // already replaced
    ws = null;
    clearTimeout(pongTimer);
    onClose?.(++tries);
    retry = setTimeout(open, Math.min(3000, 250 * 2 ** tries));
  }
  const send = (msg) => ws?.readyState === 1 && ws.send(JSON.stringify(msg));

  open();
  return {
    send,
    // After sleep a socket can look open and be dead. Ask for a sign of life, or reconnect right away.
    check() {
      if (!ws) return open();
      if (ws.readyState !== 1) return;
      const mine = ws;
      send({ t: 'ping' });
      clearTimeout(pongTimer);
      pongTimer = setTimeout(() => { drop(mine); mine.close(); }, 2000);
    },
  };
}
export const LANES = [
  { name: 'green', color: '#2ecc40' },
  { name: 'red', color: '#ff4136' },
  { name: 'yellow', color: '#ffdc00' },
  { name: 'blue', color: '#0074d9' },
];
