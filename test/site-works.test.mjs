import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validFrontier, capabilities } from '../lib/frontier.mjs';
import { worldStatus } from '../lib/preflight.mjs';
test('site works require exact input and server support', async()=>{
 const confirmation='a'.repeat(64);
 const area={x1:3,x2:8,z1:9,z2:9};
 for (const [name,args] of Object.entries({
   preview_demolition:{id:4},demolish_building:{id:4,confirmation},preview_level:{...area,y:16},level_ground:{confirmation},
   preview_surface:{...area,material:'asphalt'},lay_surface:{confirmation},
 })){
   assert.equal(capabilities.get(name),'siteWorks');
   assert.ok(validFrontier({name,args}));
   assert.equal(validFrontier({name,args:{...args,unknown:true}}),false);
 }
 assert.ok(!validFrontier({name:'level_ground',args:{confirmation:'invalid'}}));
 assert.ok(!validFrontier({name:'preview_level',args:{...area,x2:10,y:17}}));
 assert.ok(!validFrontier({name:'preview_surface',args:{...area,material:'unapproved'}}));
 const status=await worldStatus(1,'http://127.0.0.1',async()=>Response.json({worldId:1,ok:true,siteWorks:true}));
 assert.ok(status.siteWorks);
});
