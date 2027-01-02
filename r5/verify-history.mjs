import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { snapshot } from './dispatch.mjs';

const base = '5e0369776734e4a7855f18de80ef299b94ca76fa';
const git = (...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const state = snapshot();
assert.equal(state.delivered,3);
for (const {commit,path,blob} of state.tasks) {
  assert.equal(git('show','-s','--format=%P',commit),base);
  assert.equal(git('diff','--name-status',base,commit),'A\t'+path);
  assert.equal(git('ls-tree',commit,'--',path),'100644 blob '+blob+'\t'+path);
  git('merge-base','--is-ancestor',commit,'HEAD');
}
