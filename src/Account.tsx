import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import * as SecureStore from 'expo-secure-store';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { apiUrl } from './api';
import { GoogleOneTapSignIn, isCancelledResponse, isSuccessResponse } from 'react-native-nitro-google-signin';
export type AccountUser = { id: string; name: string; email: string; avatar_url: string | null };
type Session = { token: string; user: AccountUser };
const key = 'swiply.account.v1';
const googleWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || '';
export async function accountRequest(path: string, token?: string, body?: unknown) {
  const controller = new AbortController(); const timeout = setTimeout(()=>controller.abort(),15000);
  try {
    const response = await fetch(`${apiUrl()}${path}`,{ method: body === undefined ? 'GET' : 'POST',headers:{'Content-Type':'application/json',...(token ? {Authorization:`Bearer ${token}`} : {})},body:body === undefined ? undefined : JSON.stringify(body),signal:controller.signal });
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error || 'İşlem tamamlanamadı.'),{status:response.status});
    return result;
  } finally { clearTimeout(timeout); }
}
const AccountContext = createContext<{ session: Session; logout: ()=>Promise<void>; updateUser: (user: AccountUser)=>Promise<void> } | null>(null);
export function useAccount() { const account = useContext(AccountContext); if (!account) throw new Error('Hesap gerekli.'); return account; }
export default function AccountProvider({children}:{children:ReactNode}) {
  const [session,setSession] = useState<Session|null>(null), [ready,setReady] = useState(false), [error,setError]=useState('');
  useEffect(()=>{
    if(Platform.OS==='web'||!googleWebClientId)return;
    try { GoogleOneTapSignIn.configure({webClientId:googleWebClientId,offlineAccess:false}); } catch { /* Native build is configured after the OAuth client is created. */ }
  },[]);
  useEffect(()=> { let alive=true;
    SecureStore.getItemAsync(key).then(async raw=> {
      if(!raw) return;
      const cached = JSON.parse(raw) as Session;
      if(!cached.token || !cached.user?.id) return;
      try { const result = await accountRequest('/api/auth/me',cached.token); if(alive) setSession({...cached,user:result.user}); }
      catch(e) { if((e as {status?:number}).status===401) await SecureStore.deleteItemAsync(key); else if(alive) setSession(cached); }
    }).catch(()=>{if(alive)setError('Oturum okunamadı. Tekrar giriş yap.');}).finally(()=>{if(alive)setReady(true);});
    return ()=>{alive=false;};
  },[]);
  const accept = async(next:Session)=> { await SecureStore.setItemAsync(key,JSON.stringify(next)); setSession(next); };
  if(!ready) return <View style={s.loading}><ActivityIndicator color="#4F80F7"/><Text>Hesabın açılıyor…</Text></View>;
  if(!session) return <AuthForm onSuccess={accept} initialError={error}/>;
  return <AccountContext.Provider value={{session, logout:async()=>{await SecureStore.deleteItemAsync(key);setSession(null);void accountRequest('/api/auth/logout',session.token,{}).catch(()=>{});},updateUser:async user=>accept({...session,user})}}><View key={session.user.id} style={{flex:1}}>{children}</View></AccountContext.Provider>;
}
function AuthForm({onSuccess,initialError}:{onSuccess:(session:Session)=>Promise<void>;initialError:string}) {
  const [register,setRegister]=useState(false),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[name,setName]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(initialError);
  const submit=async()=>{setBusy(true);setError('');try{await onSuccess(await accountRequest(`/api/auth/${register?'register':'login'}`,undefined,{email,password,name}));}catch(e){setError(e instanceof Error?e.message:'Bağlantı kurulamadı.');}finally{setBusy(false);}};
  const submitGoogle=async()=>{setBusy(true);setError('');try{
    if(!googleWebClientId)throw new Error('Google giriş ayarı henüz tamamlanmadı.');
    await GoogleOneTapSignIn.checkPlayServices();
    const response=await GoogleOneTapSignIn.presentExplicitSignIn();
    if(isCancelledResponse(response))return;
    if(!isSuccessResponse(response)||!response.data.idToken)throw new Error('Google girişi tamamlanamadı.');
    await onSuccess(await accountRequest('/api/auth/google',undefined,{idToken:response.data.idToken}));
  }catch(e){setError(e instanceof Error?e.message:'Google ile giriş yapılamadı.');}finally{setBusy(false);}};
  return <KeyboardAvoidingView style={{flex:1,backgroundColor:'#F5F7FF'}} behavior={Platform.OS==='ios'?'padding':undefined}><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.form}>
    <Text style={s.brand}>Swiply English</Text><Text style={s.title}>{register?'Hesabını oluştur':'Tekrar hoş geldin'}</Text><Text style={s.copy}>Çalışmaların ve istatistiklerin hesabında biriksin.</Text>
    {register&&<><Text style={s.label}>Adın</Text><TextInput style={s.input} value={name} onChangeText={setName} autoComplete="name" accessibilityLabel="Adın" maxLength={60}/></>}
    <Text style={s.label}>E-posta</Text><TextInput style={s.input} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" accessibilityLabel="E-posta"/>
    <Text style={s.label}>Şifre</Text><TextInput style={s.input} value={password} onChangeText={setPassword} secureTextEntry autoComplete={register?'new-password':'current-password'} accessibilityLabel="Şifre" maxLength={128}/>
    {!!error&&<Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <Pressable disabled={busy} onPress={()=>void submit()} accessibilityRole="button" style={({pressed})=>[s.button,{opacity:busy||pressed?0.6:1}]}>{busy?<ActivityIndicator color="white"/>:<Text style={s.buttonText}>{register?'Kayıt ol':'Giriş yap'}</Text>}</Pressable>
    <Pressable disabled={busy} onPress={()=>void submitGoogle()} accessibilityRole="button" style={({pressed})=>[s.googleButton,{opacity:busy||pressed?0.6:1}]}><Text style={s.googleMark}>G</Text><Text style={s.googleButtonText}>Google ile devam et</Text></Pressable>
    <Pressable disabled={busy} onPress={()=>{setRegister(!register);setError('');}} accessibilityRole="button" style={s.switch}><Text style={s.link}>{register?'Hesabın var mı? Giriş yap':'İlk kez mi geldin? Kayıt ol'}</Text></Pressable>
  </ScrollView></KeyboardAvoidingView>;
}
const s=StyleSheet.create({loading:{flex:1,backgroundColor:'#F5F7FF',justifyContent:'center',alignItems:'center',gap:12},form:{flexGrow:1,justifyContent:'center',padding:24,paddingBottom:48},brand:{fontSize:30,fontWeight:'900',color:'#4F80F7',marginBottom:32},title:{fontSize:25,fontWeight:'800',color:'#17233F'},copy:{color:'#52627B',lineHeight:22,marginTop:8,marginBottom:24},label:{color:'#17233F',fontWeight:'700',marginBottom:8,marginTop:14},input:{backgroundColor:'white',borderColor:'#BCC8DE',borderWidth:1,borderRadius:16,padding:16,minHeight:52,fontSize:16,color:'#17233F'},button:{minHeight:52,backgroundColor:'#4F80F7',borderRadius:16,alignItems:'center',justifyContent:'center',marginTop:24},buttonText:{color:'white',fontWeight:'800',fontSize:16},googleButton:{minHeight:52,backgroundColor:'#FFFFFF',borderRadius:16,alignItems:'center',justifyContent:'center',marginTop:12,borderWidth:1,borderColor:'#CBD3E4',flexDirection:'row',gap:10},googleMark:{color:'#4285F4',fontSize:18,fontWeight:'900'},googleButtonText:{color:'#17233F',fontWeight:'800',fontSize:16},error:{color:'#B12F40',marginTop:16,lineHeight:22},switch:{minHeight:48,alignItems:'center',justifyContent:'center',marginTop:12},link:{color:'#315FC1',fontWeight:'700'}});
