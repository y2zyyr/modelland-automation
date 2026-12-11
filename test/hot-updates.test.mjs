import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runPlayer } from '../lib/player.mjs';

const response = (body, status = 200) => Response.json(body, { status });

test('an attached role receives version changes without rewriting an already attempted action', async () => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let released = 1;
  let updateSequence = 1;
  let needsRetry = true;
  const observedUpdates = [];
  const attachedGuides = [];
  const submissions = [];
  const hot = await runPlayer({
    origin:'https://world.example', token:'game-secret', turns:2, updateIntervalMs:10, pause:()=>wait(4),
    log:(e)=>observedUpdates.push(e),
    request: async(url, opts)=>{
      if(url.pathname==='/agent-updates.json'){
        assert.equal(opts.headers,undefined);
        return response({schema:1,revision:'r'+released,guideRevision:'g'+released,runnerRevision:'runner',apiRevision:'api'+released});
      }
      if(url.pathname==='/agent.txt'){
        await wait(5);
        return new Response('MODELLAND Guide '+released);
      }
      if(url.pathname==='/api/observe')return response({nextSequence:updateSequence,goal:'验收',you:{pos:{x:500,z:500}}});
      submissions.push(opts.body);
      if(needsRetry){
        needsRetry=false;
        released=2;
        await wait(36);
        return response({},503);
      }
      updateSequence++;
      return response({ok:true});
    },
    decide:async(state, signal, guide)=>{
      attachedGuides.push(guide);
      return {name:'say',args:{text:guide}};
    },
  });
  assert.equal(hot.turns,2);
  assert.equal(submissions[0],submissions[1], 'version changes may not rewrite an attempted action');
  assert.equal(attachedGuides.at(-1),'MODELLAND Guide 2');
  assert.deepEqual(observedUpdates.filter(e=>e.event==='game-update'),[
    {event:'game-update',revision:'r2',guideChanged:true,apiChanged:true,runnerChanged:false},
  ]);
});
