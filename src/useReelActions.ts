import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { accountRequest, useAccount } from './Account';

type Action = 'liked' | 'saved';
export type SavedWord = { id: string; word: string; turkish: string; type: string; category: string; unit: string; examples?: { en: string; tr: string }[] };
type Reactions = Record<string, { liked?: boolean; saved?: boolean; item?: SavedWord }>;
export type ReelActionStats = { liked: boolean; saved: boolean; likeCount: number; saveCount: number };
type Stats = Record<string, ReelActionStats>;

export function useReelActions() {
  const {session}=useAccount();
  const storageKey = `swiply.reel-actions.v1.${session.user.id}`;
  const [reactions, setReactions] = useState<Reactions>({});
  const [stats, setStats] = useState<Stats>({});
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const current = useRef<Reactions>({});
  const statsCurrent = useRef<Stats>({});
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

  const refresh = useCallback(async (keys: string[]) => {
    const uniqueKeys = [...new Set(keys)].filter(Boolean);
    if (!uniqueKeys.length) return;
    const query = uniqueKeys.map(key => `key=${encodeURIComponent(key)}`).join('&');
    const result = await accountRequest(`/api/reel-actions?${query}`, session.token);
    const serverStats = result.actions && typeof result.actions === 'object' ? result.actions as Stats : {};
    const nextStats = { ...statsCurrent.current };
    const nextReactions = { ...current.current };
    for (const key of uniqueKeys) {
      const server = serverStats[key];
      if (!server) continue;
      nextStats[key] = { liked: Boolean(server.liked), saved: Boolean(server.saved), likeCount: Number(server.likeCount) || 0, saveCount: Number(server.saveCount) || 0 };
      nextReactions[key] = { ...(nextReactions[key] || {}), liked: Boolean(server.liked), saved: Boolean(server.saved) };
    }
    statsCurrent.current = nextStats;
    current.current = nextReactions;
    setStats(nextStats);
    setReactions(nextReactions);
  }, [session.token]);

  const toggle = useCallback((key: string, action: Action, item?: SavedWord, initial?: Pick<ReelActionStats, 'likeCount' | 'saveCount'>) => {
    const previous = current.current[key] || {};
    const enabled = !previous[action];
    const nextAction = { ...previous, [action]: enabled };
    if (action === 'saved' && item) nextAction.item = item;
    const next = { ...current.current, [key]: nextAction };
    const previousStats = statsCurrent.current[key] || { liked: Boolean(previous.liked), saved: Boolean(previous.saved), likeCount: initial?.likeCount || 0, saveCount: initial?.saveCount || 0 };
    const optimisticStats = { ...previousStats, [action]: enabled, ...(action === 'liked' ? { likeCount: Math.max(0, previousStats.likeCount + (enabled ? 1 : -1)) } : { saveCount: Math.max(0, previousStats.saveCount + (enabled ? 1 : -1)) }) };
    current.current = next;
    statsCurrent.current = { ...statsCurrent.current, [key]: optimisticStats };
    setReactions(next);
    setStats(statsCurrent.current);
    queue.current = queue.current.catch(() => {}).then(async () => {
      const [, result] = await Promise.all([
        AsyncStorage.setItem(storageKey, JSON.stringify(next)),
        accountRequest('/api/reel-actions', session.token, { key, action, enabled }),
      ]);
      const server = result.action as Partial<ReelActionStats>;
      if (Number.isFinite(Number(server.likeCount)) && Number.isFinite(Number(server.saveCount))) {
        const synced = { liked: Boolean(server.liked), saved: Boolean(server.saved), likeCount: Number(server.likeCount), saveCount: Number(server.saveCount) };
        statsCurrent.current = { ...statsCurrent.current, [key]: synced };
        current.current = { ...current.current, [key]: { ...current.current[key], liked: synced.liked, saved: synced.saved } };
        setStats(statsCurrent.current);
        setReactions(current.current);
      }
      setStorageError(false);
    }).catch(() => {
      if (current.current[key]?.[action] === enabled) {
        const rolledBack = { ...current.current[key], [action]: previous[action] };
        current.current = { ...current.current, [key]: rolledBack };
        statsCurrent.current = { ...statsCurrent.current, [key]: previousStats };
        setReactions(current.current);
        setStats(statsCurrent.current);
        void AsyncStorage.setItem(storageKey, JSON.stringify(current.current)).catch(() => {});
      }
      setStorageError(true);
    });
  }, [session.token, storageKey]);
  const savedWords = useMemo(() => Object.entries(reactions).flatMap(([key, reaction]) => reaction.saved && reaction.item ? [{ ...reaction.item, key }] : []), [reactions]);
  return { reactions, stats, toggle, refresh, savedWords, ready, storageError };
}
