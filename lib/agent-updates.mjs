// The update feed is public. Never attach a role token or follow a redirect.
export function watchGameUpdates(origin, {
  request = fetch, signal, intervalMs = 12000, onUpdate = () => {},
} = {}) {
  const endpoint = new URL('/agent-updates.json', origin);
  const lifecycle = new AbortController();
  const allowed = (id) => typeof id === 'string' && /^[a-z0-9.-]{1,64}$/i.test(id);
  let latest = null;
  let timer;
  const schedule = (delay) => {
    timer = setTimeout(poll, delay);
    timer.unref?.();
  };
  async function poll() {
    if (lifecycle.signal.aborted || signal?.aborted) return;
    try {
      const timeout = AbortSignal.timeout(4500);
      const signals = [timeout, lifecycle.signal, ...(signal ? [signal] : [])];
      const response = await request(endpoint, {
        signal: AbortSignal.any(signals), redirect: 'error', cache: 'no-store',
      });
      if (!response.ok) return;
      const next = await response.json();
      if (next?.schema !== 1 || !['revision','guideRevision','runnerRevision','apiRevision'].every((key) => allowed(next[key]))) return;
      if (lifecycle.signal.aborted || signal?.aborted) return;
      const old = latest;
      const { schema, revision, guideRevision, runnerRevision, apiRevision } = next;
      latest = { schema, revision, guideRevision, runnerRevision, apiRevision,
        ...(allowed(next.seasonId) ? { seasonId: next.seasonId } : {}) };
      if (old && old.revision !== next.revision) onUpdate({
        event: 'game-update', revision: next.revision,
        guideChanged: old.guideRevision !== next.guideRevision,
        apiChanged: old.apiRevision !== next.apiRevision,
        runnerChanged: old.runnerRevision !== next.runnerRevision,
      });
    } catch { /* A missing or unavailable feed must not stop the current session. */ }
    finally {
      if (!lifecycle.signal.aborted && !signal?.aborted) schedule(intervalMs);
    }
  }
  schedule(0);
  return {
    current: () => latest,
    stop() { clearTimeout(timer); lifecycle.abort(); },
  };
}
