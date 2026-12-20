from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from automation.daily import check_files, git


class DailyChecks(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        git(self.root, 'init', '-q')
        self.day = '2026-12-21'
        self.note = 'docs/research/' + self.day + '.md'
        (self.root / 'docs/research').mkdir(parents=True)
        (self.root / self.note).write_text('https://example.org/test')
        self.result = {'status':'notes', 'tests_passed':True, 'sources':['https://example.org/test'],
                       'files':[self.note]}

    def check(self, **changes):
        return check_files(self.root, self.day, {**self.result, **changes})

    def test_accepts_notes_or_reported_change(self):
        self.assertEqual(self.check(), [self.note])
        (self.root / 'README.md').write_text('test')
        files = [self.note, 'README.md']
        self.assertEqual(self.check(files=files, status='adopt'), sorted(files))
        with self.assertRaises(ValueError):
            self.check(files=files)

    def test_missing_evidence_or_failed_tests(self):
        for changes in [{'tests_passed':False}, {'status':'failed'}, {'sources':[]},
                        {'sources':['https://example.org/unread']}, {'files':[]}]:
            with self.subTest(changes=changes), self.assertRaises(ValueError):
                self.check(**changes)

    def test_no_extra_files_or_symlinks(self):
        (self.root / 'docs/other.md').symlink_to(self.root / self.note)
        with self.assertRaises(ValueError):
            self.check()
        with self.assertRaises(ValueError):
            self.check(files=[self.note,'docs/other.md'],status='adopt')

    def test_no_automation_or_model_changes(self):
        for name in ['automation/runner.py','assets/a.md','tools/package.json','.github/workflows/run.yml']:
            p=self.root/name
            p.parent.mkdir(parents=True,exist_ok=True)
            p.write_text('test')
            with self.subTest(name=name), self.assertRaises(ValueError):
                self.check(files=[self.note,name],status='adopt')
            p.unlink()

    def test_publish_once_to_local_repository(self):
        from unittest.mock import patch
        from datetime import datetime, timedelta, timezone
        from automation import daily as runner
        import json

        day = datetime.now(timezone(timedelta(hours=9))).date().isoformat()
        note = 'docs/research/' + day + '.md'
        remote = self.root / 'remote.git'
        git(self.root, 'init', '--bare', str(remote))
        home = self.root / 'runner'
        home.mkdir()
        (home/'daily.md').write_text('test')
        normal_run = runner.run
        calls = []

        def simulate(args, cwd, **opts):
            if args[0]=='git':
                return normal_run(args,cwd,**opts)
            if args[0]=='npm':
                return
            self.assertEqual(args[0], 'codex')
            self.assertIn('--search',args)
            self.assertIn('workspace-write',args)
            calls.append('run')
            (cwd / note).parent.mkdir(parents=True, exist_ok=True)
            (cwd / note).write_text('https://example.org/test')
            output=Path(args[args.index('-o')+1])
            output.write_text(json.dumps({**self.result,'summary':'test','files':[note]}))

        with patch.dict('os.environ', {'GIT_AUTHOR_NAME':'test','GIT_AUTHOR_EMAIL':'test@example.org',
                                       'GIT_COMMITTER_NAME':'test','GIT_COMMITTER_EMAIL':'test@example.org'}):
            git(self.root, 'commit', '--allow-empty', '-m', 'seed')
            git(self.root, 'push', str(remote), 'HEAD:refs/heads/main')
            with patch.object(runner,'REMOTE',str(remote)), patch.object(runner,'run',simulate):
                runner.daily(home)
                runner.daily(home)
            self.assertEqual(calls,['run'])
            self.assertEqual(git(remote, 'show', 'main:'+note),'https://example.org/test')
            self.assertEqual(git(remote, 'rev-parse', 'main'),(home/'runs'/day/'commit.txt').read_text().strip())
