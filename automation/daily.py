"""Run the daily review in a disposable checkout, outside the user's working tree."""
import datetime as dt
import fcntl
import json
import os
from pathlib import Path
import subprocess
import tempfile
from urllib.parse import urlsplit

REMOTE = 'git@github.com:kawanoseiya/3D_Character_assets.git'
HERE = Path(__file__).resolve().parent
SCHEMA = {'type': 'object', 'additionalProperties': False,
          'properties': {'status': {'type': 'string', 'enum': ['adopt', 'notes', 'failed']},
                         'tests_passed': {'type': 'boolean'},
                         'files': {'type': 'array', 'items': {'type': 'string'}},
                         'sources': {'type': 'array', 'items': {'type': 'string'}},
                         'summary': {'type': 'string'}},
          'required': ['status', 'tests_passed', 'files', 'sources', 'summary']}


def run(args, cwd, **kwargs):
    return subprocess.run(args, cwd=cwd, check=True, timeout=kwargs.pop('timeout', 300),
                          text=True, **kwargs)


def git(repo, *args):
    return run(['git', '-c', 'core.hooksPath=/dev/null', *args], repo,
               stdout=subprocess.PIPE).stdout.strip()


def check_files(repo, day, result):
    note = f'docs/research/{day}.md'
    if result['status'] not in ('adopt', 'notes') or result['tests_passed'] is not True:
        raise ValueError('調査・検査が完了していません')
    urls = result['sources']
    if not urls or not all(urlsplit(u).scheme in ('http', 'https') and urlsplit(u).hostname for u in urls):
        raise ValueError('出典を確認できません')
    paths = set(result['files'])
    if note not in paths or (result['status']=='notes' and paths != {note}):
        raise ValueError('調査記録と採否が一致しません')
    changed = set(git(repo, 'ls-files', '-m', '-o', '--exclude-standard', '-z').strip('\0').split('\0'))
    if changed != paths or git(repo, 'diff', '--cached', '--name-only'):
        raise ValueError('報告外の変更があります')
    for name in paths:
        rel = Path(name)
        if (rel.is_absolute() or rel.as_posix()!=name or any(s.startswith('.') for s in rel.parts)
                or (name!='README.md' and rel.parts[0] not in ('docs','tools','tests'))
                or (name.startswith('docs/research/') and name!=note)
                or rel.suffix not in ('.md','.js','.cjs','.py') or 'node_modules' in rel.parts):
            raise ValueError('対象外のパス '+name)
        p = repo / name
        if p.resolve()!=p or not p.is_file() or p.stat().st_size>256000:
            raise ValueError('通常のテキストファイルが必要です')
        content = p.read_text(encoding='utf-8')
        if '\0' in content or (name==note and not all(url in content for url in urls)):
            raise ValueError('記録の出典または形式が不正です')
    return sorted(paths)


def daily(home):
    day = dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date().isoformat()
    dest = home / 'runs' / day
    dest.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='character-daily-') as tmp:
        root = Path(tmp).resolve()
        repo = root / 'work'
        git(root, 'clone', '--depth=1', '--branch', 'main', '--single-branch', REMOTE, 'work')
        if (repo / 'docs' / 'research' / (day+'.md')).exists():
            print(day, '記録済み')
            return
        base = git(repo, 'rev-parse', 'HEAD')
        run(['npm','ci','--prefix','tools','--ignore-scripts','--no-audit','--no-fund'], repo)
        schema, output = root/'schema.json', root/'result.json'
        schema.write_text(json.dumps(SCHEMA))
        prompt = (home/'daily.md').read_text() + '\n今回の記録日は日本時間の '+day+'。'
        with (dest/'session.log').open('w') as log:
            run(['codex','--search','exec','--ephemeral','--sandbox','workspace-write',
                 '--output-schema',str(schema),'-o',str(output),'-'], repo,
                input=prompt,stdout=log,stderr=subprocess.STDOUT,timeout=5400)
        result = json.loads(output.read_text())
        (dest/'result.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
        if git(repo,'rev-parse','HEAD')!=base or git(repo,'remote','get-url','--push','origin')!=REMOTE:
            raise ValueError('送信先または作業ベースが変わりました')
        paths = check_files(repo, day, result)
        (dest/'review.md').write_text((repo/'docs'/'research'/(day+'.md')).read_text())
        git(repo,'--literal-pathspecs','add','--',*paths)
        git(repo,'diff','--cached','--check')
        git(repo,'commit','-m',f"AI・3D 技術検証 {day} ({result['status']})")
        commit = git(repo,'rev-parse','HEAD')
        git(repo,'push',REMOTE,'HEAD:refs/heads/main')
        if git(repo,'ls-remote',REMOTE,'refs/heads/main').split()[0]!=commit:
            raise ValueError('送信先のコミットを要確認')
        (dest/'commit.txt').write_text(commit+'\n')
        print(day,commit)


if __name__=='__main__':
    os.umask(0o077)
    os.environ.update(GIT_TERMINAL_PROMPT='0', GIT_SSH_COMMAND='ssh -o BatchMode=yes')
    with (HERE/'run.lock').open('w') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        daily(HERE)
