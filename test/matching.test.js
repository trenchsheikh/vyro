import test from 'node:test';import assert from 'node:assert/strict';
import {matchingPreference,mediaError} from '../src/matching.js';
test('free users are restricted to worldwide matching',()=>assert.deepEqual(matchingPreference('country','GB',false),{pref_kind:'worldwide',pref_value:''}));
test('premium preferences are preserved',()=>assert.deepEqual(matchingPreference('region','Europe',true),{pref_kind:'region',pref_value:'Europe'}));
test('permission guidance is actionable',()=>assert.match(mediaError({name:'NotAllowedError'}),/browser settings/));
