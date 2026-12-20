# 毎日の技術調査

macOS のログインユーザーの LaunchAgent で、Macのローカル時刻の毎日9時に実行する。調査日の区切りは日本時間。ユーザーのログイン、ネットワーク、ChatGPT にログイン済みの Codex CLI、GitHub の SSH 認証、Git の作成者設定、Python 3、Node.js と npm を使う。実行には Codex の利用枠を使う。

1. [調査手順](daily.md) に従い、公開SNS・記事・論文・実装を調べる。GitHub の main を一時ディレクトリへ浅く複製し、作業中のファイルと分ける。ロック済みの依存を npm ci で復元し、インストールスクリプトは無効にする。
2. 検証結果を [日別記録](../docs/research/) に保存。採用時の変更は汎用ツール、テスト、資料に限定する。モデルの再生成、認証情報の変更、追加課金は対象外。見送り時は知見だけを残す。読める出典がなければ公開しない。
3. 作業用の Codex がテスト結果と採否を報告する。実行スクリプトは報告と実際の差分、許可したパス、出典の記載、Git の整合性を検査する。テストの成否は Codex の報告に基づく。変更は main に通常の push を行い、先行コミットがあれば上書きしない。ローカルの元の作業ツリーには自動マージしない。
4. 今日の記録が main にある場合は再実行を省略する。セッションは最大90分。結果、ログ、成功時のコミットIDを下記の保存先で確認できる。

## 初回設定と停止

このリポジトリ用の登録を行うにはリポジトリ直下で一度だけ実行する。設定済みの場合は上書きしない。ランナーと指示書は登録時に複製し、リモート変更で実行権限や公開処理が変わらないようにしている。

```sh
python3 automation/install_macos.py
launchctl print "gui/$(id -u)/jp.kawanoseiya.3d-character-assets.daily"
```

- 保存先は `~/Library/Application Support/3DCharacterAssetsDaily/`。日別の記録は `runs/YYYY-MM-DD/`。起動時の障害は `errors.log` に残る。
- 一時停止は `launchctl bootout "gui/$(id -u)/jp.kawanoseiya.3d-character-assets.daily"`。ログインし直すと再登録される。継続停止には停止後に `~/Library/LaunchAgents/jp.kawanoseiya.3d-character-assets.daily.plist` を LaunchAgents の外へ退避する。
- 更新は停止中に確認済みの daily.py と daily.md を保存先へコピーし、`launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/jp.kawanoseiya.3d-character-assets.daily.plist"` で再登録する。
