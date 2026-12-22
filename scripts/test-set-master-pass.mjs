import {passDelivery} from '../src/lib/setPassDelivery.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {passInput,nextMaster,passChain,masterRatio,runPass} from '../src/lib/setMasterPass.js';
import {compileGroup,createGroup} from '../src/lib/setGroups.js';
import {confirmedGroups,confirmedReferences,refreshSetReferences} from '../src/lib/setReferenceSave.js';

const row={id:'left',source_image_url:'room',image_url:'sofa',name:'Sofa',bbox:[90,100,350,600],board:{url:'sofa',crop:'left.png'}};
const pair=[row,{...row,id:'right',bbox:[600,100,950,600]}];
const group=createGroup('Furniture','room',['left','right']);
const {zones}=compileGroup(group,pair);
const sheet={views:[{url:'room'},{url:'wide'}],view_variants:{Hero:{day:'room',night:'night'}},zone_shots:[{day:'close'}],
  extracted_elements:pair,pending_elements:[{...row,id:'waiting',included:false}],reference_groups:[group,createGroup('Other','different',['other'])]};
const pass={base:'room',url:'approved',groupId:group.id,at:'now'};
const input=passInput(group,zones,'1 → A','16:9','Preserve the rug');

test('One pass carries both placements, only selected zones, and the master aspect',()=>{
  assert.equal(masterRatio(1672,941),'16:9');
  assert.equal(masterRatio(800,1200),'2:3');
  assert.equal(input.resolution,'2K');
  assert.match(input.prompt,/1 → A/);
  assert.match(input.prompt,/Preserve the rug/);
  for(const r of pair)assert.ok(input.prompt.includes(JSON.stringify(r.bbox)));
  assert.throws(()=>passInput(group,[],'','16:9'));
  assert.throws(()=>passInput(group,compileGroup(group,[row]).zones,'','16:9'));
});

test('A single generation receives the clean master, unmarked reference and no placement diagram',async()=>{
  let calls=0;
  const result=await runPass(input,'room',null,passDelivery(zones),{
    UploadFile:async({file,saveToVault})=>{assert.equal(saveToVault,false);return {file_url:await file.text()};},
    GenerateImage:async request=>{
      calls++;
      assert.deepEqual(request,{...input,reference_image_urls:['room','board']});
      return {file_url:'new',credit_cost:11};
    }
  },async(page,signal,annotated)=>{
    assert.equal(annotated,false);
    assert.deepEqual(page,zones);
    return new Blob(['board']);
  });
  assert.equal(calls,1);
  assert.equal(result.credits,11);
  assert.equal(result.url,'new');
});

test('Missing upload blocks generation. Missing provider result cannot become a master',async()=>{
  const delivery=passDelivery(zones);
  let called=false;
  await assert.rejects(runPass(input,'room',null,delivery,{UploadFile:async()=>({}),GenerateImage:()=>{called=true;}},async()=>new Blob()));
  assert.equal(called,false);
  await assert.rejects(runPass(input,'room',null,delivery,{UploadFile:async()=>({file_url:'stored'}),GenerateImage:async()=>({})},async()=>new Blob()));
});

test('Approval advances active references together, without altering the original or other angles',()=>{
  const before=structuredClone(sheet);
  const next=nextMaster(['room','wide'],sheet,pass);
  assert.deepEqual(sheet,before);
  assert.deepEqual(next.images,['approved','wide']);
  assert.deepEqual(next.sheet.view_variants.Hero,{day:'approved',night:'night'});
  assert.equal(next.sheet.views[0].url,'approved');
  assert.deepEqual(next.sheet.zone_shots,sheet.zone_shots);
  assert.equal(next.sheet.pending_elements[0].source_image_url,'approved');
  assert.equal(next.sheet.extracted_elements[0].board.crop,'left.png');
  assert.equal(next.sheet.reference_groups[0].source,'approved');
  assert.equal(next.sheet.reference_groups[1].source,'different');
  assert.equal(compileGroup(next.sheet.reference_groups[0],next.sheet.extracted_elements).zones[0].entries.length,2);
  assert.ok(confirmedGroups(next.sheet.reference_groups,next.sheet));
  assert.ok(confirmedReferences(next.sheet,JSON.parse(JSON.stringify(next.sheet))));
  assert.equal(nextMaster(next.images,next.sheet,pass),null);
  assert.equal(nextMaster(['room'],sheet,{...pass,groupId:'missing'}),null);
  const second=nextMaster(next.images,next.sheet,{...pass,base:'approved',url:'second'});
  assert.deepEqual(passChain(second.sheet.master_passes,'second').map(p=>p.base),['room','approved']);
  assert.deepEqual(passChain(second.sheet.master_passes,'unrelated'),[]);
  assert.equal(refreshSetReferences({reference_sheet:sheet},{reference_sheet:{...sheet,master_passes:[pass]}},pair,[],true),null);
});
