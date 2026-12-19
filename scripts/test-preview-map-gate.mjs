import assert from 'node:assert/strict';
import test from 'node:test';
import {findMapRun, requireMapRun} from './preview-map-gate.mjs';

const repo = 'team/game';
const pr = {head: {sha: 'feature'}, base: {ref: 'main', sha: 'base'}};
const pass = {id: 42, status: 'completed', conclusion: 'success', head_sha: 'feature',
  head_repository: {full_name: repo}, pull_requests: [pr]};

function lookup(run, common = 'base') {
  return findMapRun(repo, ['feature'], path => {
    if (path.endsWith('/compare/base...feature?per_page=1')) return common;
    assert.equal(path, 'repos/team/game/actions/workflows/map-materials.yml/runs?event=pull_request&head_sha=feature&per_page=1');
    return run;
  });
}

test('use the successful check or wait for the running check of this commit', () => {
  assert.equal(requireMapRun(lookup(pass)), pass.id);
  assert.equal(requireMapRun(lookup({...pass, status: 'in_progress', conclusion: null})), pass.id);
  for (const conclusion of ['failure', 'cancelled', 'timed_out', 'skipped']) {
    assert.throws(() => requireMapRun(lookup({...pass, conclusion})), /before publishing/);
  }
});

test('require full checks for missing runs, another source or extra changes in the test merge', () => {
  for (const run of [null, {...pass, head_sha: 'other'}, {...pass, head_repository: {full_name: 'fork/game'}},
    {...pass, pull_requests: []}, {...pass, pull_requests: [{...pr, base: {ref: 'other'}}]}]) {
    assert.equal(lookup(run), undefined);
  }
  assert.equal(lookup(pass, 'older-base'), undefined);
});

test('a merged PR must belong to this release, even when the Actions PR link is gone', () => {
  function merged(merge_commit_sha) {
    return findMapRun(repo, ['merge', 'feature'], path => {
      if (path.includes('head_sha=merge')) return null;
      if (path.includes('head_sha=feature')) return {...pass, pull_requests: []};
      if (path.endsWith('/commits/feature/pulls')) return [{...pr, merge_commit_sha}];
      return 'base';
    });
  }
  assert.equal(merged('merge').id, pass.id);
  assert.equal(merged('another-merge'), undefined);
});
