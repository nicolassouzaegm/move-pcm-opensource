import test from 'node:test';import assert from 'node:assert/strict';import {equipmentPayload,equipmentAction} from '../supabase/functions/auvo-sync/equipment-payload.mjs';
const e={id:'local',internal_code:'PCM-1',name:'Grua',active:true,installation_status:'dismantled',client_id:null};
test('stock association',()=>{const p=equipmentPayload(e);assert.equal(p.associatedCustomerId,0);assert.equal(p.associatedUserId,0)});
test('customer association',()=>assert.equal(equipmentPayload({...e,client_id:'c',clients:{auvo_id:'123'},installation_status:'installed'}).associatedCustomerId,123));
test('reject simulation and missing mapping',()=>{assert.throws(()=>equipmentPayload({...e,auvo_id:'PCM-TEST-1'}));assert.throws(()=>equipmentPayload({...e,client_id:'c'}));assert.throws(()=>equipmentPayload({...e,installation_status:'installed'}))});
test('inactive remains inactive',()=>assert.equal(equipmentPayload({...e,installation_status:'inactive'}).active,false));
test('reconciliation blocks ambiguous and missing remote bindings',()=>{assert.equal(equipmentAction(e,[]).action,'create');assert.equal(equipmentAction(e,[{id:12,identifier:'pcm-1'}]).action,'review');assert.equal(equipmentAction({...e,auvo_id:'12'},[{id:12}]).action,'update');assert.equal(equipmentAction({...e,auvo_id:'12'},[]).action,'review')});
