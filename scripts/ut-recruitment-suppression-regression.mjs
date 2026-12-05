import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
let handler, mode, providerCalls, writes;
const env={SUPABASE_URL:'https://synthetic.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture',RESEND_API_KEY:'fixture',PUBLIC_SITE_ORIGIN:'https://example.invalid',DD_UNSUBSCRIBE_SECRET:'fixture'};
globalThis.Deno={env:{get:k=>env[k]},serve:f=>{handler=f}};
globalThis.corsHeaders={};
globalThis.fetch=async(url)=>{
  assert.equal(url,'https://api.resend.com/emails');
  providerCalls++; return new Response('{}',{status:200});
};
globalThis.createClient=()=>({from(name){
 let isWrite=false;
 const chain={
 select(){return chain},eq(){return chain},is(){return chain},lt(){return chain},lte(){return chain},order(){return chain},ilike(){return chain},not(){return chain},
 update(row){isWrite=true;writes.push(row);return chain;},
 maybeSingle(){return Promise.resolve({data:mode==='suppressed'?{}:null,error:mode==='suppression-error'?{message:'fixture lookup error'}:null});},
 limit(){
  if(name==='email_jobs')return Promise.resolve({data:[{id:'fixture',template:'win_back',recipient_email:'customer@example.invalid',order_id:null,payload:{},attempts:0}],error:null});
  if(name==='email_captures')return Promise.resolve({data:mode==='unsubscribed'?[{}]:mode==='invalid-shape'?null:[],error:mode==='unsubscribe-error'?{message:'fixture lookup error'}:null});
  throw new Error(name);
 },
 then(resolve){if(!isWrite)throw Error('unexpected query'); return resolve({});}
 };
 return chain;
}});
const worker = await readFile(new URL('../supabase/functions/dd-process-email-jobs/index.ts', import.meta.url), 'utf8');
const isolatedSource = worker.replace(/^import .*$/gm, '');
await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(isolatedSource)).toString('base64'));
for(const plan of [
 ['suppression-error',503,0,0],
 ['unsubscribe-error',503,0,0],
 ['invalid-shape',503,0,0],
 ['suppressed',200,0,1],
 ['unsubscribed',200,0,1],
 ['verified-clear',200,1,1]
]){
 [mode]=plan;providerCalls=0;writes=[];
 const out=await handler(new Request('https://example.invalid',{method:'POST'}));
 assert.equal(out.status,plan[1]);
 assert.equal(providerCalls,plan[2]);
 assert.equal(writes.length,plan[3]);
 const body=await out.json();
 assert.equal(body.suppression_unavailable,plan[1]===503?1:0);
 console.log(mode,'PASS');
}
