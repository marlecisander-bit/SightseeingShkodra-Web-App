import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {createContext,runInContext} from 'node:vm';

const script = readFileSync(new URL('../../public/live-map-workspace/js/admin/admin-map-data.js',import.meta.url),'utf8');

async function loadMap(confirmedHead) {
  const map_data = {type:'FeatureCollection',features:[{type:'Feature',properties:{name:'Winter Panorama'}}]};
  const head = {id:135,status:'published',published_at:null,map_data};
  const published = {id:121,status:'published',published_at:'2026-10-28T15:51:12Z'};
  const draft = {id:134,status:'draft'};
  const loading = [];
  const toasts = [];
  const renders = [];
  const checkpoints = [];
  const client = {
    from() {
      let fields,status;
      return {
        select(value) { fields=value; return this; },
        eq(field,value) { if(field==='status')status=value; return this; },
        order() { return this; },
        limit() { return this; },
        async maybeSingle() {
          return {data: status==='published' ? published : status==='draft' ? draft :
            fields.includes('map_data') ? head : {id:confirmedHead}};
        },
      };
    },
  };
  const window = {
    addEventListener() {},
    appConfig:{projectId:'tracking-project'},
    app:{
      state:{currentUser:{id:'owner'},currentProject:{}},
      supabase:{getClient:()=>client},
      helpers:{setLoading:active=>loading.push(active),showToast:message=>toasts.push(message)},
    },
    adminWorkflow:{loaded:(...args)=>checkpoints.push(args.map(row=>row.id))},
  };
  const context = createContext({window,document:{addEventListener(){}}});
  runInContext(script,context);
  Object.assign(context,{adminRenderMapData:data=>renders.push(data),adminBuildFeatureCollection:()=>map_data});
  await runInContext('adminLoadLatestMap()',context);
  return {window,loading,toasts,renders,checkpoints};
}

test('Live Service loads the staged editor head while retaining the dated public version',async()=>{
  const result=await loadMap(135);
  assert.deepEqual(result.checkpoints,[[135,121,134]]);
  assert.equal(result.renders[0].features[0].properties.name,'Winter Panorama');
  assert.equal(result.window.app.state.loadedMapProjectId,'tracking-project');
  assert.deepEqual(result.loading,[true,false]);
});

test('Live Service still rejects a head that actually changes during loading',async()=>{
  const result=await loadMap(136);
  assert.deepEqual(result.renders,[]);
  assert.match(result.toasts[0],/Map changed while loading/);
  assert.equal(result.window.app.state.loadedMapProjectId,undefined);
  assert.deepEqual(result.loading,[true,false]);
});
