import {isDeepStrictEqual} from 'node:util';
import {randomUUID} from 'node:crypto';
import {boxesFor,viewCells} from '../../src/lib/setGroups.js';
import {configureSet,copyDesigns,acceptPass} from './setStudio.js';
import {prepareOperation,allowedMedia,previewPath} from './setOperations.js';
import {savedViews,updateWall} from '../../src/lib/setWalls.js';
import {snapshot} from '../../src/lib/setObjectBoard.js';
import {validBox} from '../../src/lib/setInventory.js';

const columns='id,name,description,tags,images,composition_elements,reference_sheet,updated_date';
const roles=['Hero / Establishing','Wide','Reverse','Left','Right','Detail','Day','Night'];
const lists=['composition_elements','extracted_elements','pending_elements','zone_shots'];
const fail=message=>{throw new Error(message);};
const array=value=>Array.isArray(value)?value:[];
const summary=row=>({
  id:row.id,name:row.name,updated_date:row.updated_date,
  images:array(row.images).filter(Boolean).length,
  composition:array(row.composition_elements).length,
  saved:array(row.reference_sheet?.extracted_elements).length,
  pending:array(row.reference_sheet?.pending_elements).length,
  boards:array(row.reference_sheet?.extracted_elements).filter(x=>x?.board?.url&&x.board.url===x.image_url).length,
  groups:array(row.reference_sheet?.reference_groups).filter(g=>g.source===row.images?.[0]).length,
  zones:array(row.reference_sheet?.zone_shots).length
});

// Replace only the current master sequence. Keep other camera setups and all reference cards.
function masterGroups(sheet,source,requested,confirmed){
  if(!source)fail('A master image is required');
  const groups=array(sheet.reference_groups);
  const other=groups.filter(g=>g.source!==source||g.wall);
  const previous=new Map(groups.filter(g=>g.source===source&&!g.wall).map(g=>[g.id,g]));
  const inventory=new Map(array(sheet.extracted_elements).map(row=>[row.id,row]));
  const result=requested.map(change=>{
    const prior=previous.get(change.id);
    if(change.id&&!prior)fail('Unknown or repeated master group');
    if(!change.name.trim()||!change.members.length)fail('A named group with references is required');
    if(prior)previous.delete(change.id);
    const group={...prior,id:prior?.id||randomUUID(),source,name:change.name.trim(),
      notes:change.notes??prior?.notes??'',ids:[],boxes:{},views:{},directions:{},splits:{}};
    for(const member of change.members){
      const key=member.id,row=inventory.get(key);
      if(!row?.image_url||group.ids.includes(key)||Object.hasOwn(Object.prototype,key))fail('Unknown or repeated reference');
      group.ids.push(key);
      for(const [prop,field] of [['boxes','boxes'],['views','views'],['directions','direction'],['splits','split']]){
        const value=member[field]??prior?.[prop]?.[key];
        if(value!==undefined)group[prop][key]=value;
      }
      if(group.boxes[key]?.some(box=>!validBox(box))||!boxesFor(group,row).length)fail('Invalid or missing placement box');
      const views=group.views[key];
      const available=viewCells(row,group.splits[key]).map(cell=>cell.key);
      if(views&&(!views.length||new Set(views).size!==views.length||views.some(v=>!available.includes(v))||
        (views.includes('full')&&views.length!==1)))fail('Invalid reference views');
    }
    return group;
  });
  if(previous.size&&!confirmed)fail('Removing groups requires confirmation');
  return [...other,...result];
}

export function setProjects(ctx,{checked,quoteFilter,safeImageUrl}) {
  const {db,user,projectUrl}=ctx;
  if(!user?.id)fail('Authentication required');
  const table=()=>db.from('set_designer_project');
  // Keep Studio RLS and scope by creator. Older rows may only have user_email.
  const mine=q=>user.email
    ? q.or('created_by_id.eq.'+quoteFilter(user.id)+',and(created_by_id.is.null,user_email.eq.'+quoteFilter(user.email)+')')
    : q.eq('created_by_id',user.id);
  async function load(id){
    const row=checked(await mine(table().select(columns)).eq('id',id).maybeSingle());
    if(!row)fail('Set project not found or not accessible');
    return row;
  }
  async function list(a){
    const offset=Math.floor(a.offset||0),limit=Math.floor(a.limit||10);
    let q=mine(table().select('id,name,updated_date,images,composition_elements,reference_sheet'));
    if(a.query?.trim())q=q.ilike('name','%'+a.query.trim().replace(/[\\%_*]/g,c=>'\\'+c)+'%');
    const rows=checked(await q.order('updated_date',{ascending:false,nullsFirst:false}).order('id').range(offset,offset+limit));
    return {records:rows.slice(0,limit).map(summary),next_offset:rows.length>limit?offset+limit:null};
  }
  async function get(a){
    const row=await load(a.id);
    const section=a.section||'project';
    const value=section==='project'?row:section==='composition_elements'?row.composition_elements:
      section==='images'?row.images:row.reference_sheet?.[section];
    const data=JSON.stringify(value??null),offset=Math.floor(a.offset||0);
    if(offset>data.length)fail('Invalid section offset');
    const result={summary:summary(row),section};
    if(!offset&&data.length<80000)return {...result,data:value??null,next_offset:null};
    const chunk=data.slice(offset,offset+24000);
    return {...result,offset,json_chunk:chunk,next_offset:offset+chunk.length<data.length?offset+chunk.length:null};
  }
  const media=url=>safeImageUrl(url,projectUrl);
  async function current(a){
    const row=await load(a.id);
    if(a.expected_updated_date!==undefined&&row.updated_date!==a.expected_updated_date)fail('Set changed. Read it again before preparing.');
    return row;
  }
  async function prepare(a,includeExisting=false){
    const row=await current(a);
    const result=await prepareOperation(row,a,ctx,media);
    if(a.action==='inventory'){
      const price=checked(await db.from('tool_pricing').select('token_cost').eq('tool_id','ai_text')
        .eq('is_active',true).order('updated_date',{ascending:false}).limit(1).maybeSingle());
      if(price?.token_cost==null||!Number.isFinite(+price.token_cost)||+price.token_cost<0)fail('Inventory quote unavailable');
      result.credits=+price.token_cost;
      if(includeExisting)result.existing=[...array(row.reference_sheet?.extracted_elements),...array(row.reference_sheet?.pending_elements)];
    }
    return result;
  }
  async function generationRefs(a){
    const row=await current(a);
    const allowed=allowedMedia(row);
    return a.urls.map(url=>{
      const checked=media(url);
      if(!allowed.has(url)&&!previewPath(checked,user.id,row.id))fail('Image not in this set');
      return checked;
    });
  }
  async function save(a){
    const old=a.id?await load(a.id):null;
    if(old&&(!a.expected_updated_date||a.expected_updated_date!==old.updated_date))fail('Set changed. Read it again before saving.');
    const f=a.fields;
    if(!Object.keys(f).length)fail('Empty change');
    if(f.accept_pass&&(!old||Object.keys(f).length!==1))fail('Accept a pass separately');
    const patch={updated_date:new Date().toISOString()};
    if(!old||f.name!==undefined){
      if(!f.name?.trim())fail('Set name required');
      patch.name=f.name.trim();
    }
    for(const key of ['tags','description'])if(Object.hasOwn(f,key))patch[key]=f[key];
    const sheet={...old?.reference_sheet};
    const images=[...array(old?.images)];
    if(f.accept_pass){
      patch.images=acceptPass(sheet,images,f.accept_pass,media,patch.updated_date);
      sheet.views=savedViews(patch.images);
    }
    for(const view of f.views||[]){
      if(!Number.isInteger(view.slot))fail('Invalid slot');
      images[view.slot]=view.url?media(view.url):null;
    }
    if(!old||f.views){
      patch.images=Array.from(images,v=>v??null);
      sheet.views=roles.flatMap((role,i)=>images[i]?[{role,url:images[i]}]:[]);
    }
    const composition=[...array(old?.composition_elements)];
    for(const change of f.items||[]){
      const {section,id,remove,fields}=change;
      if(!lists.includes(section))fail('Unknown set section');
      const rows=section==='composition_elements'?composition:[...array(sheet[section])];
      const index=rows.findIndex(x=>x.id===id);
      if(remove){
        if(index<0||fields||!a.confirm_removals)fail('Removal requires an existing item and confirmation');
        rows.splice(index,1);
      }else{
        if(!fields||!Object.keys(fields).length)fail('Missing item fields');
        const prior=rows[index];
        const item={...prior,...fields,id};
        for(const key of ['image_url','source_image_url','day','night'])if(Object.hasOwn(fields,key))item[key]=media(fields[key]);
        if(fields.board){
          if(fields.board.views&&(!fields.board.views.length||new Set(fields.board.views).size!==fields.board.views.length))fail('Invalid sheet views');
          item.board={...fields.board,url:media(fields.board.url),crop:media(fields.board.crop)};
          item.image_url=item.board.url;
          item.replacement=true;
        }else if(fields.image_url&&fields.image_url!==prior?.image_url)delete item.board;
        if(section==='extracted_elements'&&prior?.image_url&&prior.image_url!==item.image_url){
          item.variants=[snapshot(prior),...array(prior.variants).filter(v=>v.image_url!==item.image_url&&v.image_url!==prior.image_url)];
        }
        if(fields.bbox&&!validBox(fields.bbox))fail('Invalid frame');
        if(section==='extracted_elements'&&(!item.name?.trim()||!item.image_url))fail('Saved reference requires a name and image');
        if(section==='pending_elements'&&(!item.bbox||item.included===undefined))item.included=false;
        if(section==='composition_elements'&&!item.image_url)fail('Composition requires an image');
        if(section==='zone_shots'&&!item.day&&!item.night)fail('Zone requires an image');
        if(index<0)rows.push(item);else rows[index]=item;
      }
      if(section!=='composition_elements')sheet[section]=rows;
    }
    if(!old||f.items?.some(x=>x.section==='composition_elements')){
      patch.composition_elements=composition;
      sheet.composition_elements=composition;
    }
    if(f.copy_references)await copyDesigns(sheet,f.copy_references,load,a.id);
    configureSet(sheet,composition,images,f,media,a.confirm_removals);
    if(f.reference_groups){
      sheet.reference_groups=masterGroups(sheet,images[0],f.reference_groups,a.confirm_removals);
    }
    for(const variant of f.variants||[]){
      const key=variant.view;
      sheet.view_variants=updateWall(sheet.view_variants||{},key,variant.time,variant.url?media(variant.url):null,sheet.view_variants?.[key]?.[variant.time]);
    }
    if(!a.confirm_removals&&[...f.views||[],...f.variants||[]].some(x=>!x.url))fail('Clearing images requires confirmation');
    if(!old||Object.keys(sheet).length||old.reference_sheet){
      patch.reference_sheet={...sheet,version:sheet.version??1,name:patch.name??old?.name,
        description:patch.description??old?.description??'',updated_at:patch.updated_date};
    }
    const query=old?mine(table().update(patch)).eq('id',a.id).eq('updated_date',a.expected_updated_date):
      table().insert({...patch,user_email:user.email,created_by_id:user.id});
    const result=checked(await query.select(columns).maybeSingle());
    if(!result)fail('Save not confirmed. Reload this set before editing.');
    for(const key of Object.keys(patch)){
      if(key!=='updated_date'&&!isDeepStrictEqual(result[key],patch[key]))
        fail('Returned set differs from requested changes. Read the project before retrying.');
    }
    return {verified:true,summary:summary(result)};
  }
  return {list,get,save,generationRefs,prepare};
}
