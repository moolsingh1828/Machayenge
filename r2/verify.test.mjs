import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {verify} from "./verify.mjs";
const req = readFileSync(new URL("../.agents/r2/01-request.json",import.meta.url));
const encode = x => Buffer.from(JSON.stringify(x));
const fixture = {run:"r2", from:"chatgpt", to:"coordinator", type:"response",feedback:"Fixture only",
  challenge:JSON.parse(req).challenge, replyTo:"06d84b3c725e5ac6af7268307793b48cae6eca9b"};
test("request alone is pending",()=>assert.equal(verify(req),"WAITING_FOR_CHATGPT"));
test("bound reply passes",()=>assert.equal(verify(req,encode(fixture)),"MATCHED_RESPONSE"));
test("reject stale, empty, wrong sender and replayed replies",()=>{
  for(const change of [{from:"wrong"},{challenge:"other"},{run:"r1"},{feedback:" "},{replyTo:"old"}])
    assert.throws(()=>verify(req,encode({...fixture,...change})));
  assert.throws(()=>verify(Buffer.concat([req,Buffer.from(" ")]),encode(fixture)));
});
