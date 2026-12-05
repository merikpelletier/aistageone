import React,{useState,useEffect,useRef} from 'react';
import {Heart} from 'lucide-react';
import {supabase} from '@/api/base44Client';
import {useAuth} from '@/lib/AuthContext';
import {useStudioTranslation} from '@/lib/useStudioTranslation';
import {getPlatformLanguage} from '@/lib/translationDictionary';

export default function DossierLikeButton({dossierId}){
 const {user,isLoadingAuth}=useAuth();
 const tr=useStudioTranslation();
 const t=(k,en,fr)=>tr('creative_room.'+k,getPlatformLanguage()==='fr'?fr:en);
 const [liked,setLiked]=useState(false),[busy,setBusy]=useState(true),[error,setError]=useState(false);
 const active=useRef(null);
 const key=dossierId+':'+(user?.id||'');
 useEffect(()=>{
  let alive=true;active.current=key;setLiked(false);setError(false);setBusy(true);
  if(!dossierId||!user?.id){setBusy(false);return ()=>{alive=false;active.current=null;};}
  void (async()=>{try{const {data,error}=await supabase.from('dossier_like').select('dossier_id').eq('dossier_id',dossierId).eq('user_id',user.id).maybeSingle();if(error)throw error;if(alive)setLiked(!!data);}catch{if(alive)setError(true);}finally{if(alive)setBusy(false);}})();
  return ()=>{alive=false;active.current=null;};
 },[key]);
 const toggle=async e=>{
  e.stopPropagation();if(busy||!user?.id||!dossierId||error)return;
  setBusy(true);
  try{const q=supabase.from('dossier_like');const {error}=await(liked?q.delete().eq('dossier_id',dossierId).eq('user_id',user.id):q.insert({dossier_id:dossierId,user_id:user.id}));if(error)throw error;if(active.current===key)setLiked(!liked);}catch{if(active.current===key)setError(true);}finally{if(active.current===key)setBusy(false);}
 };
 const label=error?t('like_error','Unable to save your like.','Impossible d’enregistrer ton J’aime.'):!user?.id?t('like_sign_in','Sign in to like','Connecte-toi pour aimer'):liked?t('unlike','Remove like','Retirer le J’aime'):t('like','Like this dossier','Aimer ce Dossier');
 return <button type="button" title={label} aria-label={label} aria-pressed={liked} disabled={busy||isLoadingAuth||!user?.id||error} onClick={toggle} className="bg-black/60 backdrop-blur-sm rounded-full p-2.5 lg:p-1.5 disabled:opacity-50 hover:bg-black/80"><Heart size={18} className={(liked?'fill-red-500 text-red-500':'text-white')+' lg:w-3.5 lg:h-3.5'}/></button>;
}
