import {test} from 'node:test'
import assert from 'node:assert/strict'
import {publicAge,readIntroAge,saveIntroAge} from '../src/introAge.js'

test('only valid, explicitly shared ages persist per identity until cleared',()=>{
 const values=new Map()
 globalThis.sessionStorage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)}
 for(const invalid of [null,'',17,121,'21.5','21a','18-24'])assert.equal(publicAge(invalid),'')
 saveIntroAge('a',25)
 assert.equal(readIntroAge('a'),'25')
 assert.equal(readIntroAge('b'),'')
 saveIntroAge('a','')
 assert.equal(readIntroAge('a'),'')
})
