import { activate, fetchAndActivate, getRemoteConfig, getValue, onConfigUpdate } from 'firebase/remote-config';
import { DEFAULT_POLICY, parsePolicy, type Policy } from '../core/policy/types';
import { app } from './app';

const rc = getRemoteConfig(app);
rc.settings.minimumFetchIntervalMillis = import.meta.env.DEV ? 0 : 60_000;
rc.defaultConfig = { policy_v1: JSON.stringify(DEFAULT_POLICY) };

const read = () => parsePolicy(getValue(rc, 'policy_v1').asString());

/**
 * Loads the routing policy from Remote Config (key policy_v1) and calls back on every change, live.
 * Offline or on any error the bundled default applies, so routing never depends on the network.
 */
export function watchPolicy(onChange: (policy: Policy) => void) {
  onChange(read());
  fetchAndActivate(rc).then(() => onChange(read()), () => {});
  onConfigUpdate(rc, {
    next: () => activate(rc).then(() => onChange(read())),
    error: () => {}, // realtime updates are a bonus; the fetched policy stays in force
    complete: () => {},
  });
}
