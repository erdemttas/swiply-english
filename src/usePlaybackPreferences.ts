import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { defaultPreferences, normalizePreferences, type PlaybackPreferences } from './playbackPreferences';
import { useAccount } from './Account';

export function usePlaybackPreferences() {
  const {session}=useAccount();
  const storageKey=`swiply.playback-preferences.v1.${session.user.id}`;
  const [preferences, setPreferences] = useState<PlaybackPreferences>(defaultPreferences);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const current = useRef<PlaybackPreferences>(defaultPreferences);
  const queue = useRef(Promise.resolve());
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(storageKey).then(raw => {
      if (!alive) return;
      current.current = normalizePreferences(raw ? JSON.parse(raw) : null);
      setPreferences(current.current);
    }).catch(() => { if (alive) setError(true); }).finally(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, [storageKey]);
  const update = useCallback((patch: Partial<PlaybackPreferences>) => {
    const next = normalizePreferences({ ...current.current, ...patch });
    current.current = next;
    setPreferences(next);
    queue.current = queue.current.catch(() => {}).then(() => AsyncStorage.setItem(storageKey, JSON.stringify(next))).then(() => setError(false)).catch(() => setError(true));
  }, [storageKey]);
  return { preferences, update, ready, error };
}
