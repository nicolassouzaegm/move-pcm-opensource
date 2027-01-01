import test from 'node:test';import assert from 'node:assert/strict';import {labelUrl,parseLabel,allowedServices} from '../src/domain/labels.mjs';
const o='https://move-pcm.example.com',e='12345678-1234-1234-1234-123456789abc',c='aaaaaaaa-1234-1234-1234-123456789abc';
test('QR round trip and client reference',()=>assert.deepEqual(parseLabel(labelUrl(o,e,c),o),{equipment:e,client:c}));
test('foreign or malformed links rejected',()=>{for(const x of ['https://fake.example/#pcm/'+e+'/'+c,o+'/#pcm/bad/'+c,o+'/foo#pcm/'+e+'/'+c,o+'/?x=1#pcm/'+e+'/'+c])assert.equal(parseLabel(x,o),null)});
test('mobile installation rules',()=>{assert.deepEqual(allowedServices({mobile:true,installation_status:'dismantled'}),['Montagem']);assert.ok(!allowedServices({mobile:false,installation_status:'installed'}).includes('Desmontagem'));assert.deepEqual(allowedServices({mobile:true,installation_status:'inactive'}),[])});

test('Permanent QR without customer round trip',()=>assert.deepEqual(parseLabel(labelUrl(o,e,null),o),{equipment:e,client:null}));
test('Invalid customer reference remains rejected',()=>assert.equal(parseLabel(o+'/#pcm/'+e+'/bad',o),null));
