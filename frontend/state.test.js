import { test } from "node:test";
import assert from "node:assert/strict";
import { status, permissions } from "./state.js";
const p = { executed:false,cancelled:false,expiresAt:100n,executeAfter:60n,approvalCount:3n,approvalsRequired:3n,proposer:"0xabc",amount:1n };
test("status precedence and exact blockchain boundaries",() => {
  assert.equal(status({...p,executed:true},100n),"executed");
  assert.equal(status({...p,cancelled:true},100n),"cancelled");
  assert.equal(status(p,100n),"expired");
  assert.equal(status(p,60n),"ready");
  assert.equal(status(p,59n),"timelocked");
  assert.equal(status({...p,approvalCount:2n},59n),"pending");
});
test("actions match owner, proposer, vote and balance restrictions",() => {
  assert.equal(permissions(p,59n,"0xabc",true,true,1n).cancel,true);
  assert.equal(permissions(p,60n,"0xabc",true,true,1n).cancel,false);
  assert.equal(permissions(p,59n,"0xdef",true,true,1n).cancel,false);
  assert.equal(permissions(p,60n,"0xabc",true,true,0n).execute,false);
  assert.equal(permissions(p,60n,"0xabc",true,true,1n).execute,true);
  assert.equal(permissions(p,59n,"0xabc",true,true,1n).approve,false);
  assert.equal(permissions(p,59n,"0xabc",true,true,1n).revoke,true);
  for (const allowed of Object.values(permissions(p,60n,null,false,false,1n))) assert.equal(allowed,false);
  for (const allowed of Object.values(permissions(p,100n,"0xabc",true,true,1n))) assert.equal(allowed,false);
});
