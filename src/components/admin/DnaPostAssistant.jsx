import React,{useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {base44,supabase} from '@/api/base44Client';
import {publicationLanguage} from '@/lib/marketingPublishing';
import {loadDNA,dnaInstructions} from '@/lib/productionDNA';

const limits={title:200,caption:10000,hashtags:1000,production_notes:2000};
const schema={type:'object',required:Object.keys(limits),
  properties:Object.fromEntries(Object.keys(limits).map(key=>[key,{type:'string'}]))};

export default function DnaPostAssistant({form,media,campaign,L,apply}){
  const [mission,setMission]=useState('');
  const lang=publicationLanguage(form);
  const input=JSON.stringify({mission,form});
  const proposal=useMutation({mutationFn:async()=>{
    const productionDNA=await loadDNA(supabase,form.brand,lang,media);
    const {title,caption,production_notes,network,brand,destination_path,media_ids,hashtags}=form;
    const {data,error}=await base44.functions.invoke('invoke-llm',{
      instructions:'Write one organic social post tailored to the selected network in '+
        (lang==='fr'?'natural Quebec French':'English')+'. '+dnaInstructions+
        'Use only the supplied mission, draft and campaign for factual claims. No invented links, prices, releases or features. Keep the internal title under 200 characters. Return caption without hashtags or link, separate hashtags, and practical production_notes under 2000 characters. Preserve existing production constraints. No markdown. Return JSON.',
      prompt:JSON.stringify({brand,network,language:lang,mission,destination_path,productionDNA,
        draft:{title,caption,production_notes,hashtags},
        campaign:campaign&&{name:campaign.name,audience:campaign.audience,objective:campaign.objective},
        selectedMedia:media.filter(m=>media_ids.includes(m.id)).map(({id,name,description})=>({id,name,description}))}),
      response_json_schema:schema
    });
    if(error)throw error;
    const patch={};
    for(const [key,max] of Object.entries(limits)){
      if(typeof data?.[key]!=='string'||data[key].length>max)
        throw Error(L('Invalid response. Draft unchanged.','Réponse invalide. Brouillon inchangé.'));
      patch[key]=data[key].trim();
    }
    if(!patch.title||!patch.caption)throw Error(L('Empty proposal','Proposition vide'));
    return {input,patch,count:productionDNA.resources.length};
  }});
  const result=proposal.data?.input===input?proposal.data:null;
  return <details className="rounded-lg border border-teal-500/50 p-3 space-y-2">
    <summary className="text-teal-200">{L('Write with production DNA','Rédiger avec l’ADN')} · {lang.toUpperCase()}</summary>
    <label>{L('What should this post achieve?','Quel est l’objectif de cette publication ?')}
      <textarea className="w-full p-2" rows={3} maxLength={3000} value={mission} disabled={proposal.isPending}
        onChange={e=>setMission(e.target.value)} placeholder={L('Invite costume designers to join the preview','Inviter les costumiers à la préouverture')}/>
    </label>
    <small>{L('Uses platform credits. Preview only.','Utilise des crédits. Aperçu avant toute modification.')}</small>
    <button type="button" className="border px-3 py-2" disabled={!mission.trim()||proposal.isPending}
      onClick={()=>{if(window.confirm(L('Use credits to generate a proposal?','Utiliser des crédits pour générer une proposition ?')))proposal.mutate();}}>
      {proposal.isPending?'…':L('Suggest a post','Proposer une publication')}</button>
    {proposal.isError&&<p role="alert">{proposal.error.message}</p>}
    {result&&<div className="whitespace-pre-wrap space-y-2 break-words">
      <small>{L('Reference profiles supplied','Fiches transmises')} · {result.count}</small>
      <strong>{result.patch.title}</strong><p>{result.patch.caption}</p><p>{result.patch.hashtags}</p>
      <small>{L('Production notes','Notes de production')}</small><p>{result.patch.production_notes}</p>
      <button type="button" className="border px-3 py-2" onClick={()=>{apply(result.patch);proposal.reset();}}>
        {L('Use this text and notes in the draft','Appliquer le texte et les notes au brouillon')}</button>
    </div>}
  </details>;
}
