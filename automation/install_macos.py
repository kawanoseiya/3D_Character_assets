"""Install a per-user LaunchAgent. Keep the published runner independent of later Git edits."""
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys

LABEL = 'jp.kawanoseiya.3d-character-assets.daily'
BASE = Path.home() / 'Library'
HOME = BASE / 'Application Support' / '3DCharacterAssetsDaily'
PLIST = BASE / 'LaunchAgents' / (LABEL+'.plist')
DOMAIN = 'gui/'+str(os.getuid())


def main():
    if sys.platform != 'darwin':
        raise SystemExit('macOS が必要です')
    if PLIST.exists() or HOME.exists():
        raise SystemExit('既存の設定を保持しました。更新する場合は automation/README.md を参照。')
    paths = [Path(shutil.which(tool) or '').parent for tool in ('codex','node','npm','git')]
    path = os.pathsep.join(dict.fromkeys(str(p) for p in paths if p.is_absolute()))
    env = {'PATH':path+':/usr/bin:/bin:/usr/sbin:/sbin','TZ':'Asia/Tokyo'}
    os.umask(0o077)
    config = {'Label':LABEL, 'ProgramArguments':['/usr/bin/python3',str(HOME/'daily.py')],
              'WorkingDirectory':str(HOME),'StartCalendarInterval':{'Hour':9,'Minute':0},
              'EnvironmentVariables':env,'StandardOutPath':str(HOME/'daily.log'),
              'StandardErrorPath':str(HOME/'errors.log')}
    HOME.mkdir(parents=True)
    for name in ('daily.py','daily.md'):
        shutil.copyfile(Path(__file__).with_name(name),HOME/name)
    PLIST.parent.mkdir(parents=True,exist_ok=True)
    with PLIST.open('xb') as f:
        plistlib.dump(config,f)
    subprocess.run(['plutil','-lint',str(PLIST)],check=True)
    subprocess.run(['launchctl','bootstrap',DOMAIN,str(PLIST)],check=True)
    subprocess.run(['launchctl','print',DOMAIN+'/'+LABEL],check=True,stdout=subprocess.DEVNULL)
    print(LABEL,'registered',config['StartCalendarInterval'])


if __name__=='__main__':
    main()
