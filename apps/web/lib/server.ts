/** Address of the game server. Without a setting it is port 3200 on the same computer as the website. */
export function gameServer(setting: string | null): string {
  return setting ?? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname}:3200`;
}

/** A free server sleeps when nobody plays. A small question wakes it while you pick your fighter. */
export function wakeServer(setting: string | null) {
  const url = gameServer(setting).replace(/^ws/, 'http');
  void fetch(`${url}/health`, { mode: 'no-cors', cache: 'no-store' }).catch(() => {});
}
