# v008 の再検査

v007を元に wink.cjs が Face、Lashes_Brows、Lid.R、Lid.L の閉眼と笑顔の差分をGLBへ書き込む。2K画像、基準形状、アニメーションは保存する。自動まばたきとの優先順位、開いた目の視線と中間の瞳の補正は viewer.js と render.js。従来の衣装や共通下地はHTML専用。元の衣装・身体の完全分離は未実施。

保存版の隣に複製して実行。Nodeから three、jpeg-js、pngjs、esbuild、playwright とChromeを利用する。v003、v006、v007を同階層に保持する。変形の入力はv007、手足の既存アニメーションの照合にはv006のキーを使用する。

```sh
node work/wink.cjs
cp delivery/heroine.glb work/repeat.glb
node work/wink.cjs
node work/bundle.cjs
cp delivery/index.html work/first.html
node work/bundle.cjs
node work/eyes.cjs ../v007/delivery/heroine.glb evidence/before.png
node work/eyes.cjs
node work/stride.cjs
node work/qa.cjs
node work/browser.cjs --compare
node work/wink-check.cjs
node work/browser.cjs
node work/check-body.cjs
node work/accessory.cjs
node work/verify.cjs
node work/gallery.cjs
node work/sheets.cjs
```

matched.json は各版のChrome比較。初回表示は軽量な画像を含む最初の描画。元衣装と水着を各30フレーム準備後180フレーム測る。最終調整後は --compare --latest で不変のv006、v007は保存し、v008のみ再取得。overlap.png は左からv006、v007、v008。上段は右、下段は左の指定。旧版の得点は旧版の記録に限定する。
