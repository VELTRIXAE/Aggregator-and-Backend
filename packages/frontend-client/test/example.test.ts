import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('the documented example accepts a matching swap and rejects a weakened limit',()=>{
 const example=fileURLToPath(new URL('../examples/verify-prepared-swap.mjs',import.meta.url));
 const output=execFileSync(process.execPath,[example],{encoding:'utf8'});
 assert.match(output,/^Accepted:/m);
 assert.match(output,/^Rejected: WEAK_LIMIT\./m);
});
