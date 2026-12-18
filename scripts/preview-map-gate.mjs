import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const git = (...args) => execFileSync('git', args, {encoding: 'utf8'}).trim();
const api = (path, query) => JSON.parse(execFileSync('gh', ['api', path, '--jq', query + ' | @json'], {encoding: 'utf8'}));

// A normal GitHub merge may introduce a new commit ID without changing the
// files. Only consider its PR parent if the two complete trees are identical.
export function previewCommits(ref = 'HEAD') {
  const [head, , second] = git('rev-list', '-1', '--parents', ref).split(' ');
  if (second && git('rev-parse', head + '^{tree}') === git('rev-parse', second + '^{tree}')) {
    return [head, second];
  }
  return [head];
}

export function findMapRun(repo, commits, read = api) {
  for (const sha of commits) {
    // Take the newest run, including a pending or failed rerun. Filtering by
    // success here would let an old pass hide a more recent failure.
    const run = read(`repos/${repo}/actions/workflows/map-materials.yml/runs?event=pull_request&head_sha=${sha}&per_page=1`,
      '.workflow_runs[0]');
    if (!run || run.head_sha !== sha || run.head_repository?.full_name !== repo) continue;
    // GitHub clears the associated PR list on some completed merges. In that
    // case require the PR whose merge is exactly the version being packaged.
    const prs = run.pull_requests.length || sha === commits[0] ? run.pull_requests :
      read(`repos/${repo}/commits/${sha}/pulls`, '.').filter(p => p.merge_commit_sha === commits[0]);
    const pr = prs.find(p => p.head.sha === sha && p.base.ref === 'main');
    if (!pr) continue;
    // The PR job checks GitHub's test merge, not the bare branch. If main
    // contributed other changes, require a fresh check of this preview.
    const base = pr.base.sha;
    const common = read(`repos/${repo}/compare/${base}...${sha}?per_page=1`, '.merge_base_commit.sha');
    if (common === base) return run;
  }
}

export function requireMapRun(run) {
  if (run?.status === 'completed' && run.conclusion !== 'success') {
    throw Error(`Map checks ${run.id} ended with ${run.conclusion}. Fix or rerun them before publishing.`);
  }
  return run?.id;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let run;
  try {
    run = findMapRun(process.env.GITHUB_REPOSITORY, previewCommits());
  } catch {
    console.error('Could not verify PR map checks. Running the full gate in this build.');
  }
  const id = requireMapRun(run);
  if (id) console.log(id);
}
