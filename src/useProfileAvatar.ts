import { useCallback, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { useAccount, accountRequest } from './Account';

export function useProfileAvatar() {
  const {session,updateUser}=useAccount();
  const [uploading,setUploading]=useState(false);
  const [error,setError]=useState('');
  const pickAvatar=useCallback(async()=>{
    setError('');
    try {
      const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],allowsEditing:true,aspect:[1,1],quality:0.7,base64:true});
      if(result.canceled)return;
      const asset=result.assets?.[0];
      if(!asset?.base64)throw new Error('Fotoğraf okunamadı.');
      if(asset.base64.length>7*1024*1024)throw new Error('Fotoğraf çok büyük. Daha küçük bir fotoğraf seç.');
      setUploading(true);
      const uploaded=await accountRequest('/api/profile/avatar',session.token,{base64:asset.base64,mimeType:'image/jpeg'});
      await updateUser({...session.user,avatar_url:uploaded.url});
    } catch(e){setError(e instanceof Error?e.message:'Fotoğraf yüklenemedi.');}
    finally{setUploading(false);}
  },[session,updateUser]);
  return {avatarUrl:session.user.avatar_url,uploading,error,pickAvatar};
}
