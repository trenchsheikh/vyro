import test from 'node:test'
import assert from 'node:assert/strict'
import {validateBuild} from '../build-config.js'
test('frontend configuration cannot accidentally publish server credentials or partially enable accounts',()=>{
 const config={VITE_SUPABASE_URL:'https://example.supabase.co',VITE_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',TURN_KEY_API_TOKEN:'fixture',TURN_KEY_ID:'fixture'}
 assert.equal(validateBuild({},true),'preview')
 assert.equal(validateBuild(config,true),'backend')
 assert.equal(validateBuild({...config,TURN_KEY_ID:'',TURN_KEY_API_TOKEN:''},true),'accounts-only')
 for(const override of [{VITE_SUPABASE_URL:''},{VITE_SUPABASE_URL:'http://127.0.0.1:3000'},{VITE_SUPABASE_PUBLISHABLE_KEY:'sb_secret_example'},{VITE_ALLOW_SIGNUP:'true'},{VITE_TURN_KEY_API_TOKEN:'test'},{TURN_KEY_API_TOKEN:''}])assert.throws(()=>validateBuild({...config,...override},true))
})
