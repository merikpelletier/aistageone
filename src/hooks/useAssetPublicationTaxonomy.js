import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/api/supabaseClient';
export function useAssetPublicationTaxonomy(enabled=true) {
 return useQuery({queryKey:['asset-publication-taxonomy'],enabled,staleTime:0,refetchOnMount:'always',refetchOnWindowFocus:'always',refetchInterval:15000,queryFn:async()=>{
 const [categories,subs,prices]=await Promise.all([
 supabase.from('asset_category').select('id,key,label_en,label_fr,display_order').eq('is_active',true).eq('is_free_reference',false).order('display_order'),
 supabase.from('asset_subcategory').select('id,key,category_id,label_en,label_fr,display_order').eq('is_active',true).order('display_order'),
 supabase.from('asset_standard_price').select('category_id,credits')]);
 if(categories.error||subs.error||prices.error)throw categories.error||subs.error||prices.error;
 return {categories:categories.data||[],subcategories:subs.data||[],prices:prices.data||[]};
 }});
}
export const catalogLabel=(item,language)=>language==='fr'?item.label_fr||item.label_en:item.label_en||item.label_fr;
