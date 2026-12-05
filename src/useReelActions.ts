import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAccount } from './Account';

type Action = 'liked' | 'saved';
export type SavedWord = { id: string; word: string; turkish: string; type: string; category: string; unit: string; examples?: { en: string; tr: string }[] };
type Reactions = Record<string, { liked?: boolean; saved?: boolean; item?: SavedWord }>;

export function useReelActions() {
  const {session}=useAccount();
  const storageKey = `swiply.reel-actions.v1.${session.user.id}`;
  const [reactions, setReactions] = useState<Reactions>({});
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const current = useRef<Reactions>({});
  const queue = useRef(Promise.resolve());
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(storageKey).then(raw => {
      if (!alive) return;
      const parsed = raw ? JSON.parse(raw) : {};
      current.current = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
      setReactions(current.current);
    }).catch(() => { if (alive) setStorageError(true); }).finally(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, [storageKey]);

  const toggle = useCallback((key: string, action: Action, item?: SavedWord) => {
    const previous = current.current[key] || {};
    const nextAction = { ...previous, [action]: !previous[action] };
    if (action === 'saved' && item) nextAction.item = item;
    const next = { ...current.current, [key]: nextAction };
    current.current = next;
    setReactions(next);
    queue.current = queue.current.catch(() => {}).then(() => AsyncStorage.setItem(storageKey, JSON.stringify(next))).then(() => setStorageError(false)).catch(() => setStorageError(true));
  }, [storageKey]);
  const savedWords = useMemo(() => Object.entries(reactions).flatMap(([key, reaction]) => reaction.saved && reaction.item ? [{ ...reaction.item, key }] : []), [reactions]);
  return { reactions, toggle, savedWords, ready, storageError };
}
