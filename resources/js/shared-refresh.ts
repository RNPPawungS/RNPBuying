// Read-only shared-state checks. Recheck revision and edit safety after every GET.
export function createSharedRefresh<T>(options: {
  read: (signal: AbortSignal) => Promise<{data:T; revision:number}>;
  revision: () => number;
  safe: () => boolean;
  visible: () => boolean;
  apply: (snapshot:{data:T; revision:number}) => void;
  notify: () => void;
}) {
  let controller:AbortController | null = null;
  let stopped = false;
  return {
    async check() {
      if (stopped || controller || !options.visible()) return;
      const request = new AbortController(); controller = request;
      try {
        const snapshot = await options.read(request.signal);
        if (stopped || request.signal.aborted || !Number.isSafeInteger(snapshot.revision) || snapshot.revision <= options.revision()) return;
        if (!options.visible() || !options.safe()) { options.notify(); return; }
        options.apply(snapshot);
      } catch { /* Keep the current workspace; the next visible check retries. */ }
      finally { if (controller === request) controller = null; }
    },
    stop() { stopped = true; controller?.abort(); },
  };
}
