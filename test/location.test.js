import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../api/location.js'
test('only return a country to the opt-in request',()=>{
 const headers={'sec-fetch-site':'same-origin','x-vercel-ip-country':'BR'}
 const res={setHeader(){},status(n){this.n=n;return this},end(){},json(data){return data}}
 handler({method:'POST',headers},res)
 assert.equal(res.n,403)
 headers['x-veyro-location']='allow'
 assert.deepEqual(handler({method:'POST',headers},res),{country:'BR'})
 delete headers['x-vercel-ip-country']
 assert.deepEqual(handler({method:'POST',headers},res),{country:null})
})
