import React,{useState} from 'react';
import {useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {supabase} from '@/api/supabaseClient';
import {useStudioTranslation} from '@/lib/useStudioTranslation';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
const get=async promise=>{const {data,error}=await promise;if(error)throw error;return data;};
export default function AdminAssetCommerce(){
 const t=useStudioTranslation(),qc=useQueryClient();
 const [draft,setDraft]=useState({}),[sellerDraft,setSellerDraft]=useState({}),[notice,setNotice]=useState('');
 const settings=useQuery({queryKey:['asset-shop-commerce-settings'],queryFn:()=>get(supabase.from('asset_shop_commerce_settings').select('*').eq('id',true).single())});
 const sellers=useQuery({queryKey:['asset-shop-sellers'],queryFn:()=>get(supabase.rpc('admin_asset_shop_sellers'))});
 const sales=useQuery({queryKey:['asset-shop-sales'],queryFn:()=>get(supabase.from('asset_credit_sale').select('id,asset_id,seller_id,credits,gross_cad,settlement_status,created_at').order('created_at',{ascending:false}).limit(100))});
 const settlements=useQuery({queryKey:['asset-shop-monthly-settlements'],queryFn:()=>get(supabase.from('asset_shop_monthly_settlement').select('id,seller_id,settlement_month,amount_cad,status').order('settlement_month',{ascending:false}).limit(100))});
 const save=useMutation({mutationFn:async({kind,row})=>{
 if(kind==='settings'){
 const values={};for(const k of ['annual_access_cad','management_fee_cad','payout_minimum_cad']){const v=draft[k]??settings.data?.[k];if(v===''||v==null){if(k==='payout_minimum_cad')throw Error('Minimum required');values[k]=null;continue;}const n=Number(v);if(!Number.isFinite(n)||n<0||(k==='payout_minimum_cad'&&n<=0)||Math.abs(n*100-Math.round(n*100))>1e-6)throw Error('Invalid amount');values[k]=n;}
 await get(supabase.from('asset_shop_commerce_settings').update({...values,updated_at:new Date().toISOString()}).eq('id',true).select('id').single());
 }else{const d=sellerDraft[row.seller_id]||{},date=d.date??row.sales_access_until?.slice(0,10),enabled=d.enabled??row.enabled;if(!date)throw Error('Access expiry required');await get(supabase.from('asset_shop_seller').upsert({seller_id:row.seller_id,sales_access_until:new Date(date+'T23:59:59Z').toISOString(),enabled},{onConflict:'seller_id'}).select('seller_id').single());}
 },onSuccess:async()=>{setNotice(t('assetshop.saved','Saved'));await Promise.all([qc.invalidateQueries({queryKey:['asset-shop-commerce-settings']}),qc.invalidateQueries({queryKey:['asset-shop-sellers']})]);},onError:e=>setNotice(e.message)});
 const labels={funding_review:t('assetshop.review','Funding review'),platform_sale:t('assetshop.platform','Platform sale'),payable:t('assetshop.payable','Payable'),paid:t('assetshop.paid','Paid'),reversed:t('assetshop.reversed','Reversed')};
 return <section data-asset-shop-commerce className="mb-5 rounded-xl border border-white/10 bg-zinc-950 p-4 space-y-5">
 <h3 className="font-bold">{t('assetshop.commerce','Seller management')}</h3>
 {[settings,sellers,sales,settlements].map((q,i)=>q.error?<p key={i} role="alert" className="text-red-300 text-sm">{q.error.message}</p>:null)}
 {settings.data&&<div className="flex flex-wrap gap-3 items-end">{[['annual_access_cad',t('assetshop.annual','Annual sales access (CAD)')],['management_fee_cad',t('assetshop.fee','Management fee per sale (CAD)')],['payout_minimum_cad',t('assetshop.payoutminimum','Minimum monthly settlement (CAD)')]].map(([k,label])=><label key={k} className="text-xs space-y-1">{label}<Input type="number" min="0" step=".01" value={draft[k]??settings.data[k]??''} placeholder={t('assetshop.unconfigured','Not configured')} onChange={e=>setDraft(v=>({...v,[k]:e.target.value}))}/></label>)}<Button disabled={save.isPending} onClick={()=>save.mutate({kind:'settings'})}>{t('assetshop.save','Save')}</Button></div>}
 <p className="text-xs text-zinc-400">{t('assetshop.feenotice','Fees are configuration only until the funded settlement engine is enabled.')}</p>
 <div className="max-h-96 overflow-auto space-y-2">{(sellers.data||[]).map(row=>{const d=sellerDraft[row.seller_id]||{};const change=v=>setSellerDraft(old=>({...old,[row.seller_id]:{...old[row.seller_id],...v}}));return <div key={row.seller_id} className="flex flex-wrap items-end gap-3 border-t border-white/10 py-2"><div className="min-w-40 flex-1 text-sm break-all">{row.email}<div className="text-xs text-zinc-400">{t('assetshop.stripe','Stripe Connect status (informational)')}: {row.stripe_connected?t('assetshop.connected','Connected'):t('assetshop.notconnected','Not connected')}</div></div><label className="text-xs">{t('assetshop.expiry','Access expiry')}<Input type="date" value={d.date??row.sales_access_until?.slice(0,10)??''} onChange={e=>change({date:e.target.value})}/></label><label className="flex gap-2 items-center text-xs pb-2"><input type="checkbox" checked={d.enabled??row.enabled} onChange={e=>change({enabled:e.target.checked})}/>{t('assetshop.enabled','Sales enabled')}</label><Button size="sm" disabled={save.isPending||!(d.date??row.sales_access_until)} onClick={()=>save.mutate({kind:'seller',row})}>{t('assetshop.save','Save')}</Button></div>;})}</div>
 <h3 className="font-bold">{t('assetshop.sales','Asset sales')}</h3>
 <div className="text-sm space-y-2">{sales.data?.length===0&&<p>{t('assetshop.empty','No sales yet')}</p>}{(sales.data||[]).map(s=><div key={s.id} className="flex flex-wrap gap-3 border-t border-white/10 pt-2"><span className="flex-1 break-all">{s.asset_id}</span><span>{s.credits} cr.</span><span>{Number(s.gross_cad).toFixed(2)} CAD</span><span>{labels[s.settlement_status]||s.settlement_status}</span></div>)}</div>
 <h3 className="font-bold">{t('assetshop.settlements','Monthly settlements')}</h3>
 <p className="text-xs text-zinc-400">{t('assetshop.settlementnotice','Only verified funded sales can be settled. Bank transfers are not activated.')}</p>
 {(settlements.data||[]).map(s=><div key={s.id} className="flex flex-wrap gap-3 border-t border-white/10 py-2 text-sm"><span>{s.settlement_month}</span><span className="flex-1 break-all">{sellers.data?.find(r=>r.seller_id===s.seller_id)?.email||s.seller_id}</span><span>{Number(s.amount_cad).toFixed(2)} CAD</span><span>{s.status}</span></div>)}
 {notice&&<p role="status" className="text-sm">{notice}</p>}
 </section>;
}
