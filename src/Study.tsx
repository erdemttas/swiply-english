import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { useAccount, accountRequest } from './Account';
import { buildStudyStats, dayKey, elapsedStudy, createStudyEvent, type StudyEvent } from './studyMath';
import { StudyQueue } from './studyQueue';
import { useVisitDays } from './useVisitDays';
const StudyContext = createContext<{events:StudyEvent[];visitDays:string[];ready:boolean;error:string;sync:()=>Promise<void>;append:(event:StudyEvent)=>void}|null>(null);
export function useStudy(){const context=useContext(StudyContext);if(!context)throw new Error('Çalışma kaydı hazır değil.');return context;}
export const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Istanbul';
export function StudyProvider({children}:{children:ReactNode}){
  const {session}=useAccount();
  const visitDays=useVisitDays(timeZone);
  const [events,setEvents]=useState<StudyEvent[]>([]),[ready,setReady]=useState(false),[error,setError]=useState('');
  const alive=useRef(true);
  const [engine]=useState(()=>new StudyQueue(`swiply.study.v1.${session.user.id}`,AsyncStorage,setEvents));
  useEffect(()=>{alive.current=true;void engine.init().then(()=>{if(alive.current)setReady(true);}).catch(()=>{if(alive.current)setError('Çalışma kaydı cihazdan okunamadı.');});return()=>{alive.current=false;};},[engine]);
  const append=useCallback((event:StudyEvent)=>{void engine.append(event).catch(()=>{if(alive.current)setError('Kayıt cihazda saklanamadı.');});},[engine]);
  const sync=useCallback(async(force=false)=>{
    try{
      if(!force && !(await engine.hasPending())) return;
      await engine.sync(async batch=>(await accountRequest('/api/activity',session.token,{events:batch})).accepted,async()=>(await accountRequest(`/api/statistics?zone=${encodeURIComponent(timeZone)}`,session.token)).events);
      if(alive.current){setError('');setReady(true);}
    }catch(e){if(alive.current)setError((e as {status?:number}).status===401?'Oturum süren dolmuş. Çıkış yapıp tekrar giriş yap.':'Çevrimdışı: kayıtların cihazda, bağlantı gelince gönderilecek.');}
  },[engine,session.token]);
  useEffect(()=>{if(!ready)return;const initial=setTimeout(()=>void sync(true).catch(()=>{}),0);const interval=setInterval(()=>{if(AppState.currentState==='active')void sync().catch(()=>{});},30000);const listener=AppState.addEventListener('change',state=>{if(state==='active')void sync(true).catch(()=>{});});return()=>{clearTimeout(initial);clearInterval(interval);listener.remove();};},[ready,sync]);
  return <StudyContext.Provider value={{events,visitDays,ready,error,sync,append}}>{children}</StudyContext.Provider>;
}
export function useToday(){const [now,setNow]=useState(()=>Date.now());useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer);},[]);return dayKey(now,timeZone);}
export function useStudySummary(){const {events}=useStudy();const today=useToday();return useMemo(()=>buildStudyStats(events,timeZone,today),[events,today]);}
export function useStudyTimer({category,unit,word,mode,enabled}:{category:string;unit:string;word:string;mode:'video'|'reading';enabled:boolean}){
  const {append,ready}=useStudy();const [focused,setFocused]=useState(AppState.currentState==='active');
  const lastTouch=useRef(0);
  const touch=useCallback(()=>{lastTouch.current=performance.now();},[]);
  useEffect(()=>{const state=AppState.addEventListener('change',value=>{setFocused(value==='active');});const blur=AppState.addEventListener('blur',()=>setFocused(false));const focus=AppState.addEventListener('focus',()=>setFocused(AppState.currentState==='active'));return()=>{state.remove();blur.remove();focus.remove();};},[]);
  useEffect(()=>{
    if(!enabled||!ready||!focused||!word)return;
    lastTouch.current=performance.now();
    let previous=performance.now(),started=Date.now(),duration=0;
    const flush=()=>{const event=createStudyEvent(started,duration,{category,unit,word,mode},Math.random().toString(36).slice(2,12));if(event)append(event);duration=0;started=Date.now();};
    const tick=()=>{const now=performance.now();const active=AppState.currentState==='active'&&(mode==='video'||now-lastTouch.current<30000);const elapsed=elapsedStudy(previous,now,active);previous=now;if(!elapsed){flush();return;}if(!duration)started=Date.now()-elapsed;duration+=elapsed;if(duration>=5000)flush();};
    const interval=setInterval(tick,1000);
    return()=>{clearInterval(interval);tick();flush();};
  },[append,enabled,ready,focused,category,unit,word,mode]);
  return touch;
}
