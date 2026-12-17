"""Summarise a finished workflow run for people and agents.

On failure: name each failed job and step, keep the tail of that step's log,
write it to the job summary, and keep one comment up to date on the pull
request (or one issue for main). On success: mark an earlier report as fixed.
Reads only logs and metadata; never runs code from the pull request.
"""

import json
import os
import re
import subprocess
import sys
from datetime import datetime, timedelta

TAIL_LINES = 60
MAX_BODY = 60_000
FAILED = {"failure", "timed_out", "startup_failure"}

TS = re.compile(r"^\ufeff?(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.\d+)?Z ?")
ANSI = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")
QUEUE_BRANCH = re.compile(r"^gh-readonly-queue/[^/]+/pr-(\d+)-[0-9a-f]+$")


def gh(*args, data=None, raw=False):
    cmd = ["gh", "api", *args]
    if data is not None:
        cmd += ["--input", "-"]
    out = subprocess.run(
        cmd,
        input=json.dumps(data) if data is not None else None,
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    return out if raw else json.loads(out or "null")


def parse_time(value):
    return datetime.strptime(value[:19], "%Y-%m-%dT%H:%M:%S") if value else None


def step_tail(log, step):
    start = parse_time(step.get("started_at"))
    end = parse_time(step.get("completed_at"))
    picked = []
    for line in log.splitlines():
        match = TS.match(line)
        if not match:
            continue
        when = datetime.strptime(match.group(1), "%Y-%m-%dT%H:%M:%S")
        if start and when < start:
            continue
        if end and when > end + timedelta(seconds=1):
            continue
        picked.append(ANSI.sub("", line[match.end():]))
    last_error = max((i for i, l in enumerate(picked) if l.startswith("##[error]")), default=None)
    return picked if last_error is None else picked[: last_error + 1]


def job_section(repo, job):
    failed_steps = [s for s in job.get("steps") or [] if s.get("conclusion") in FAILED]
    names = ", ".join(f"`{s['name']}`" for s in failed_steps) or "(no step marked failed)"
    lines = [f"### {job['name']}: {job['conclusion']}", f"Failed step: {names} · [job log]({job['html_url']})", ""]
    try:
        log = gh(f"repos/{repo}/actions/jobs/{job['id']}/logs", raw=True)
    except subprocess.CalledProcessError:
        lines.append("_The job log could not be read._")
        return lines
    if failed_steps:
        tail = []
        for step in failed_steps:
            tail += step_tail(log, step)
    else:
        tail = [ANSI.sub("", TS.sub("", l)) for l in log.splitlines()]
    tail = [l for l in tail if not l.startswith(("##[group]", "##[endgroup]"))][-TAIL_LINES:]
    errors = [l for l in tail if l.startswith("##[error]")]
    if errors:
        lines += ["Errors:", ""] + [f"- {e[len('##[error]'):].strip()[:300]}" for e in errors[:5]] + [""]
    fence = "~~~~~~"
    body = "\n".join(tail).replace(fence, "~~~~~")
    lines += [f"<details><summary>Last {len(tail)} lines of the failed step</summary>", "", fence, body, fence, "", "</details>", ""]
    return lines


def pull_numbers(repo, run):
    if run["event"] == "merge_group":
        match = QUEUE_BRANCH.match(run["head_branch"] or "")
        return [int(match.group(1))] if match else []
    numbers = [p["number"] for p in run.get("pull_requests") or []]
    if numbers:
        return numbers
    pulls = gh(f"repos/{repo}/commits/{run['head_sha']}/pulls")
    return [p["number"] for p in pulls if p["state"] == "open" and p["head"]["sha"] == run["head_sha"]]


def own_comment(repo, number, marker):
    for page in range(1, 11):
        comments = gh(f"repos/{repo}/issues/{number}/comments?per_page=100&page={page}")
        for c in comments:
            if marker in c.get("body", "") and c["user"]["login"] == "github-actions[bot]":
                return c
        if len(comments) < 100:
            return None
    return None


def main_issue(repo, title, marker):
    issues = gh(f"repos/{repo}/issues?state=open&creator=app%2Fgithub-actions&per_page=100")
    for issue in issues:
        if issue["title"] == title and marker in (issue.get("body") or ""):
            return issue
    return None


def main():
    repo = os.environ["REPO"]
    run_id = os.environ["RUN_ID"]
    dry_run = os.environ.get("DRY_RUN") == "1"
    run = gh(f"repos/{repo}/actions/runs/{run_id}")
    failed = run["conclusion"] in FAILED
    short = run["head_sha"][:7]
    marker = f"<!-- kowhai-ci-failure-report: {run['path']} -->"
    issue_title = f"{run['name']} is failing on main"
    on_main = run["event"] == "push" and run["head_branch"] == gh(f"repos/{repo}")["default_branch"]

    if failed:
        jobs = gh(f"repos/{repo}/actions/runs/{run_id}/jobs?filter=latest&per_page=100")["jobs"]
        bad = [j for j in jobs if j.get("conclusion") in FAILED]
        lines = [
            marker,
            f"## {run['name']} failed on `{short}` ({run['head_branch']})",
            f"[Run #{run['run_number']}, attempt {run['run_attempt']}]({run['html_url']}) · {len(bad)} of {len(jobs)} jobs failed",
            "",
        ]
        if run["event"] == "merge_group":
            lines += [
                "This ran in the merge queue, on this pull request merged with the latest `main` and any pull requests ahead of it in the queue. GitHub took the pull request out of the queue. Fix the failure (or wait for the one ahead of it to be fixed), then add it to the queue again.",
                "",
            ]
        if not bad:
            lines.append("No job started. Open the run page for the reason GitHub gives.")
        for job in bad:
            lines += job_section(repo, job)
        body = "\n".join(lines)
        if len(body) > MAX_BODY:
            body = body[:MAX_BODY] + "\n\n_Report cut for length; see the run._\n~~~~~~\n</details>"
    else:
        body = "\n".join([
            marker,
            f"## Fixed: {run['name']} passed on `{short}`",
            f"[Run #{run['run_number']}]({run['html_url']}). The earlier failure report is out of date.",
        ])

    if dry_run:
        print(body)
        return
    if failed:
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as summary:
            summary.write(body + "\n")

    if on_main:
        issue = main_issue(repo, issue_title, marker)
        if failed and issue is None:
            gh(f"repos/{repo}/issues", data={"title": issue_title, "body": body})
        elif failed:
            gh(f"repos/{repo}/issues/{issue['number']}/comments", data={"body": body})
        elif issue is not None:
            gh(f"repos/{repo}/issues/{issue['number']}/comments", data={"body": body})
            gh("-X", "PATCH", f"repos/{repo}/issues/{issue['number']}", data={"state": "closed"})
        return

    for number in pull_numbers(repo, run):
        comment = own_comment(repo, number, marker)
        if comment is not None:
            if failed or "## Fixed:" not in comment["body"]:
                gh("-X", "PATCH", f"repos/{repo}/issues/comments/{comment['id']}", data={"body": body})
        elif failed:
            gh(f"repos/{repo}/issues/{number}/comments", data={"body": body})


if __name__ == "__main__":
    sys.exit(main())
