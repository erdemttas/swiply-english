import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { useAccount, accountRequest } from './Account';
import { defaultProfileAvatar, profileAvatars } from './profileAvatars';

export function useProfileAvatar() {
  const {session,updateUser}=useAccount();
  const [uploading,setUploading]=useState(false);
  const [error,setError]=useState('');
  const [selectedAvatarKey,setSelectedAvatarKey]=useState<string | null>(null);
  const avatarStorageKey='swiply.profile-avatar.v1.'+session.user.id;
  useEffect(() => {
    let alive = true;
    void AsyncStorage.getItem(avatarStorageKey).then(value => {
      if (alive && profileAvatars.some(avatar => avatar.key === value)) setSelectedAvatarKey(value);
    }).catch(() => {});
    return () => { alive = false; };
  }, [avatarStorageKey]);
  const selectAvatar=useCallback(async(avatarKey: string)=>{
    if (!profileAvatars.some(avatar => avatar.key === avatarKey)) return;
    setError('');
    setSelectedAvatarKey(avatarKey);
    try { await AsyncStorage.setItem(avatarStorageKey, avatarKey); }
    catch { setError('Avatar seçildi; cihazda kalıcı kaydedilemedi.'); }
  },[avatarStorageKey]);
  const pickPhoto=useCallback(async()=>{
    setError('');
    try {
      const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],allowsEditing:true,aspect:[1,1],quality:0.7,base64:true});
      if(result.canceled)return;
      const asset=result.assets?.[0];
      if(!asset?.base64)throw new Error('Fotoğraf okunamadı.');
      if(asset.base64.length>7*1024*1024)throw new Error('Fotoğraf çok büyük. Daha küçük bir fotoğraf seç.');
      setUploading(true);
      const uploaded=await accountRequest('/api/profile/avatar',session.token,{base64:asset.base64,mimeType:'image/jpeg'});
      await AsyncStorage.removeItem(avatarStorageKey).catch(() => {});
      setSelectedAvatarKey(null);
      await updateUser({...session.user,avatar_url:uploaded.url});
    } catch(e){setError(e instanceof Error?e.message:'Fotoğraf yüklenemedi.');}
    finally{setUploading(false);}
  },[avatarStorageKey,session,updateUser]);
  const selectedAvatar=profileAvatars.find(avatar => avatar.key === selectedAvatarKey);
  const avatarSource=selectedAvatar?.source || (session.user.avatar_url ? { uri: session.user.avatar_url } : defaultProfileAvatar);
  return {avatarSource,selectedAvatarKey,uploading,error,pickPhoto,selectAvatar};
}
