import React, {useRef} from 'react';
import {Loader2,WandSparkles} from 'lucide-react';
import {useAiPriceQuote} from '@/hooks/useAiPriceQuote';

export function QuoteButton({input,model,run,busy,t,disabled=false}) {
  const {quote,loading}=useAiPriceQuote({service:'generateCharacterSheet',kind:'image',input,modelKey:model});
  const locked=useRef(false);
  return <button type="button" className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-teal-300 px-3 py-2 font-bold text-black disabled:opacity-60"
    disabled={disabled || busy || loading || !quote?.credits} onClick={async()=>{
      if(locked.current || !quote?.credits) return;
      locked.current=true;
      try {await run();} finally {locked.current=false;}
    }}>
    {busy?<Loader2 size={16} className="animate-spin"/>:<WandSparkles size={16}/>}
    {busy?t('working','Création en cours…','Creating…'):quote?.credits?
      t('generate','Générer et ajouter à la loge','Generate and add to dressing room')+' · '+quote.credits+' '+t('credits','crédits','credits'):
      loading?t('pricing','Calcul du prix…','Getting price…'):t('waiting','En attente du tarif','Waiting for price')}
  </button>;
}
