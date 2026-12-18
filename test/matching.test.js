import test from 'node:test';import assert from 'node:assert/strict';
import {matchingPreference} from '../src/matching.js';
test('free users may select a country',()=>assert.deepEqual(matchingPreference('country','GB',false),{pref_kind:'country',pref_value:'GB'}));
test('premium preferences are preserved',()=>assert.deepEqual(matchingPreference('region','Europe',true),{pref_kind:'region',pref_value:'Europe'}));
