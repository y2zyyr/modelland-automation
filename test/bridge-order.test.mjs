import { test } from 'node:test';
import assert from 'node:assert/strict';
import {runPlayer} from '../lib/player.mjs';
const span={x:1505,z:507,x2:1505,z2:521,width:3};
async function run(mode) {
  const project={name:'build_house',args:{blueprint:'long_bridge',...span,...(mode==='foot'?{x2:1514,footbridge:true}:{})},autoBuild:true};
  let steps=0;
  const result=await runPlayer({
    token:'test',origin:'http://localhost',turns:6,minutes:0.1,
    actionList:mode==='limited'?['build_house']:['build_house','move_to'],
    pause:async()=>{},decide:async()=>project,
    request:async(url,options)=>{
      if(url.pathname==='/agent.txt')return new Response('MODELLAND test');
      if(url.pathname==='/agent-updates.json')return Response.json({});
      if(url.pathname==='/api/observe')return Response.json({worldId:1,you:{id:1,pos:{x:1506,z:520},inventory:{stone:46}},goal:'cross',nextSequence:steps+1});
      if(url.pathname==='/api/bridge-plan'){
        assert.equal(url.searchParams.get('x'),'1505');
        assert.equal(options.headers.Authorization,'Bearer test');
        if(mode==='foot'){assert.equal(url.searchParams.get('footbridge'),'true');assert.equal(url.searchParams.get('x2'),'1514')}
        if(['success','foot'].includes(mode)&&steps===2)return Response.json({worldId:1,stage:'complete',buildingId:9});
        const nextAction=steps===1&&['success','foot'].includes(mode)?{name:'build_house',args:project.args}:{name:'move_to',args:{x:1505,z:521}};
        return Response.json({stage:'ready',worldId:1,nextAction});
      }
      assert.equal(url.pathname,'/api/sandbox/act');
      const body=JSON.parse(options.body);assert.ok(!body.source.includes('autoBuild'));
      return Response.json({ok:true,sequence:++steps});
    }});
  return [result.stop,steps];
}
test('bridge order walks, builds and verifies completion',async()=>assert.deepEqual(await run('success'),['plan-complete',2]));
test('bridge order respects action permissions',async()=>assert.deepEqual(await run('limited'),['plan-incomplete',0]));
test('bridge order ends repeated no-progress decisions',async()=>assert.deepEqual(await run('stuck'),['plan-incomplete',3]));
test('diagonal footbridge retains direction and crossing type',async()=>assert.deepEqual(await run('foot'),['plan-complete',2]));
