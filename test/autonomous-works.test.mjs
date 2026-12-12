import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runPlayer} from '../lib/player.mjs';
const receipt='f'.repeat(64);
const jobs=[
  ['preview_surface','lay_surface',{x1:4,z1:3,x2:7,z2:3,material:'asphalt'}],
  ['preview_level','level_ground',{x1:4,z1:3,x2:7,z2:3,y:18}],
  ['preview_demolition','demolish_building',{id:3}]
];
export async function simulation(run,row,mode='normal'){
 const [preview,commit,args]=row;
 let sequence=1,attempts=0,decisions=0,proposal;
 const actions=[], logs=[],inputs=[];
 const request=async(url,opts={})=>{
   if(url.pathname==='/agent.txt')return new Response('MODELLAND guide');
   if(url.pathname==='/api/status')return Response.json({ok:true,siteWorks:true,worldId:1});
   if(url.pathname==='/agent-updates.json')return Response.json({});
   if(url.pathname==='/api/observe')return Response.json({worldId:1,nextSequence:sequence,goal:'construct',map:'',
     you:{id:1,energy:50,inventory:{stone:mode==='poor'?0:10},pos:{x:4,z:4}},
     studio:{tick:mode==='expired'?3002:100,workPreview:proposal}});
   if(url.pathname!=='/api/sandbox/act')throw Error('unexpected route');
   const input=JSON.parse(opts.body);
   const cmd=JSON.parse(input.source.slice(7,-1));
   actions.push(cmd);
   if(cmd.name===preview){
     proposal={action:commit,confirmation:receipt,expiresTick:3000,target:args,cost:{stone:1},energy:2};
     return Response.json({ok:true,sequence:sequence++,preview:proposal});
   }
   if(cmd.name===commit&&attempts++===0)return Response.json({}, {status:503});
   return Response.json({ok:true,sequence:sequence++,paved:4});
 };
 const out=await run({origin:'http://127.0.0.1',token:'private',request,turns:2,minutes:0.05,
   actionList:['set_goal','rest',preview,commit],log:entry=>logs.push(entry),
   pause:async()=>{await new Promise(resolve=>setImmediate(resolve))},
   decide:async state=>{inputs.push(state);return decisions++===0?{name:preview,args,autoBuild:mode!=='only'}:{name:'rest',args:{}}}});
 assert.equal(out.turns,2);
 assert.equal(actions[0].name,preview);assert.ok(!('autoBuild' in actions[0]));
 if(mode==='normal'){
   assert.equal(decisions,1);
   assert.equal(actions[1].name,commit);assert.equal(actions[1].args.confirmation,receipt);
   assert.deepEqual(actions[1],actions[2]);
   if(commit==='demolish_building')assert.equal(actions[1].args.id,3);
 }else{
   assert.deepEqual(actions.map(a=>a.name),[preview,'rest']);
   assert.equal(inputs[1].studio.workPreview.ready,mode==='only');
 }
 assert.ok(!JSON.stringify({logs,inputs}).includes(receipt));
}
for(const row of jobs)test('autonomous '+row[1]+' retries unchanged',()=>simulation(runPlayer,row));
for(const mode of ['only','poor','expired'])test('no auto commit: '+mode,()=>simulation(runPlayer,jobs[0],mode));
