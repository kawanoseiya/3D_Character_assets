# 汎用3Dモデル制作

人物、動物、メカ、家具、背景などを対象に、重要部品の試作から納品後の再検証までを扱う。ここに含まれるのは制作ルールと評価用のCLI。生成エンジンや外部キットの素材は含まない。

**制作前に [制作方式の確認](docs/workflow.md) を読む。** Codex と Claude Code は人型キャラクターを初回から統合方式で制作する。頭部と身体をそれぞれ四方向の資料から Tripo で独立生成し、表情・揺れを含めて同じ版で検証する。ユーザーの指定を優先する。

1. [汎用3Dモデル制作の考え方](docs/integrated-design.md) を読み、用途に応じて何を作り込み、どこを自由に変えられるようにするかを考える。
2. [制作手順](docs/production.md) で資料、分割方法、出力条件を決める。
3. [採点基準](docs/scoring.md) で同じ納品版の20項目を確認する。
4. [改善記録](docs/improvements.md) に再利用できる発見を残す。

[方式の比較と目標値](docs/comparison.md) は設計の参考。個々のモデルは実際に確認した結果で採点する。

## 新しいモデルを作る例

Python 3.9 以上、外部パッケージ不要。リポジトリ直下で実行する。

```sh
python3 tools/asset.py init assets/ceramic-pot/v001
```

作成した版の brief.md に条件を記入する。例えば陶器なら「棚に置く高さ18 cmの壺。特徴は細い首、青い釉薬、左右非対称の絵柄。実寸で接地し、近接・斜光で確認。複製して並べ、色違いも試す」と書き、対象環境と性能予算も決める。

| 保存先 | 内容 |
|---|---|
| source/ | 原案、図面、多方向資料 |
| work/ | 編集可能な原本、部品、作業記録 |
| delivery/ | 実際に使用するファイル一式。形式は任意 |
| evidence/ | 比較画像、試験動画、計測ログ。納品物とは分ける |

資料準備後、3D生成前に方式を記録する。陶器は静物なので general を使う。人型では上記のリンク先の integrated の例に従う。

```sh
python3 tools/asset.py preflight assets/ceramic-pot/v001 --workflow general --scope "静物の陶器。器の形状と絵柄を別々に編集"
```

制作したモデルを delivery/ に置く。GLB またはバイナリ形式の VRM なら構造の概要を確認できる。

```sh
python3 tools/asset.py inspect assets/ceramic-pot/v001/delivery/pot.glb
python3 tools/asset.py snapshot assets/ceramic-pot/v001
```

inspect の三角形数はメッシュ定義単位で、インスタンス数や画面での実描画量は含まない。モーフ数はプリミティブあたりの最大。形式の完全な検証や品質の自動判定は行わない。

snapshot は制作方式、納品一式、brief.md の SHA-256 を記録し、review.json を一度だけ作る。統合方式では生成原本・工程記録・工程の証拠も固定する。検査後、各項目に次のように記入する。evidence は evidence/ からの相対パス。未確認の points は null のままにする。

```json
{
  "C1": {
    "points": 4,
    "reason": "高さ18 cm、底面の浮きなし。原点が底面中心から0.3 mmずれているが許容範囲内。",
    "evidence": "dimensions.png"
  }
}
```

重大な問題は blockers 配列、次の改善点は next に記入する。証拠は実際に開いて確認する。CLI はパスとファイルの存在・空でないことだけを確認する。

```sh
python3 tools/asset.py score assets/ceramic-pot/v001
```

終了コードは 0 が採用候補、1 が要改善、2 が未確認で保留、3 が入力不備または納品物・条件の変更。改善時は v002 を新規作成し、前版の点数と証拠を上書きせず同条件で検査する。配布先で必要な依存ファイルは delivery/ に含める。

## 検査ツールのテスト

```sh
python3 -m unittest discover -s tests
```
