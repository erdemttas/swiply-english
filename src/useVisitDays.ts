import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { useAccount, accountRequest } from './Account';
import { dayKey } from './studyMath';
export function useVisitDays(zone:string){
  const {session}=useAccount();const [days,setDays]=useState<string[]>([]);
  useEffect(()=>{
    let alive=true,busy=false,lastRemoteDay='';let known:string[]=[];const key=`swiply.visit-days.v1.${session.user.id}`;
    const update=async()=>{
      const today=dayKey(Date.now(),zone);
      if(busy||!alive||AppState.currentState!=='active'||lastRemoteDay===today)return;busy=true;
      try{
        const raw=await AsyncStorage.getItem(key);known=raw?JSON.parse(raw):[];
        known=[...new Set([...known,today])].sort();
        await AsyncStorage.setItem(key,JSON.stringify(known));if(alive)setDays(known);
        let remote:string[]=[];
        for(let i=0;i<known.length;i+=200){const result=await accountRequest('/api/visits',session.token,{days:known.slice(i,i+200)});remote=result.days;}
        known=[...new Set([...known,...remote])].sort();lastRemoteDay=today;await AsyncStorage.setItem(key,JSON.stringify(known));if(alive)setDays(known);
      }catch{/* Local visit days stay available for the next retry. */}finally{busy=false;}
    };
    void update();const subscription=AppState.addEventListener('change',state=>{if(state==='active')void update();});
    return()=>{alive=false;subscription.remove();};
  },[session.user.id,session.token,zone]);
  return days;
}
