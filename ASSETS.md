# 港の光と表面素材

## アスター湾

背景はこのゲーム用にBlenderで設計した架空の港町です。[街の生成スクリプト](models/build_bay.py) が岸壁、街区、観覧車、ガラス張りのホール、ツインタワー、橋、展望塔、船、空と雲を組み立てます。昼・夕方・夜の3種類の光で360度のHDRパノラマを作り、海やバイザーの反射にも同じ光を使います。実在する街の写真や地図は使用していません。

ゲーム用のファイルは `aster-day.webp`、`aster-sunset.webp`、`aster-night.webp` と各ファイルの軽量版です。端末上では対戦エリアや桟橋など手前のモデルをリアルタイムで描画し、遠景にはこのパノラマを表示します。

## 表面の質感

床、木材、金属には [Poly Haven](https://polyhaven.com/) の [CC0 素材](https://polyhaven.com/license) を使用しています。各作品を撮影・加工した方々に感謝します。ゲームに必要な画像はすべて [public/assets/harbour/](public/assets/harbour/) に同梱しています。プレイ中に素材サイトへはアクセスしません。

| 使用箇所 | 元の作品 | 作者 | ゲーム用のファイル |
| --- | --- | --- | --- |
| 対戦コートの舗装 | [Concrete Floor Worn 02](https://polyhaven.com/a/concrete_floor_worn_02) | Dimitrios Savva | `apron.webp`、`apron-surface.webp` |
| ロビーの桟橋 | [Wood Planks Grey](https://polyhaven.com/a/wood_planks_grey) | Rob Tuytel | `timber.webp`、`timber-surface.webp` |
| コンクリートの汚れ | [Dirty Concrete](https://polyhaven.com/a/dirty_concrete) | Rob Tuytel | `salt.webp` の赤チャンネル |
| 金属表面の使用感 | [Blue Metal Plate](https://polyhaven.com/a/blue_metal_plate) | Rob Tuytel | `salt.webp` の緑・青チャンネル |

モチとシューター、着せ替え小物、服、モード用アイコンの編集用データは [models/](models/) にあります。船、岸壁、クレーン、コート、ジャンプ台、機材ケース、表彰台などはゲーム内で立体形状を組み立てています。

## ルール別のステージ

[ステージデータ](public/src/venues.js) から各ルール用の坂、橋、発射台、遮蔽物を組み立てます。[周囲の建築物](public/src/landmarks.js) は、描画用のメッシュを区画ごとにまとめています。ステージ選択用の `court-0.webp` 〜 `court-14.webp` は、ゲーム本体で各ステージを描いた画像です。

## モチと紹介画像

[モチの形状](models/build_mochi.py) と [遠距離用の形状](models/build_lod.py) をBlenderで作成し、ゲーム向けにGLB形式で書き出します。スーツと帽子の選択画像も同じモデルから描画しています。

[紹介画像](public/assets/share.jpg) には、夜のアスター湾でゲームの3Dモデルを並べた専用カットを使用しています。リポジトリの表紙とゲームのリンクプレビューは同じ1280 × 640ピクセルの画像です。

## 音楽と効果音

[Breakwater](public/assets/breakwater.mp3)、[Lime Riot](public/assets/lime-riot.mp3)、[Afterglow](public/assets/afterglow.mp3)、[Jetstream](public/assets/jetstream.mp3) はこのゲーム用に OpenAI Sound で生成したインスト曲です。各91秒のステレオ音源を MP3 に変換し、90秒の試合に合わせて再生します。[選曲設定](public/src/playlist.js) で曲ごとに音量差を補正します。

[アクション用の効果音](public/assets/fizz-kit.mp3) は、このゲーム専用に OpenAI Sound で出力した炭酸の噴射、水風船の破裂、電磁砲など6点の録音を使用しています。[ミックス処理](tools/mix-fizz.mjs) で必要な部分を切り出し、速度、音量、定位、残響を調整し、低域の衝撃音や気泡、金属の響きを重ねました。27種の効果音を1つのファイルに収め、[再生位置](public/src/fizz.js) を指定して鳴らします。[Web Audio](public/src/effects.js) で距離と向き、同時発音数、BGMとの音量バランスを調整します。読み込み中は短い合成音を使用します。

## 素材を再生成する場合

プレイには再生成の作業は不要です。背景の再生成にはBlender 5.3とNode.js 22.12以降を使いました。次のコマンドで3種類の8Kパノラマと編集用の `AsterSound.blend` を作業用ディレクトリへ書き出し、配信用に変換します。軽い試作には `-- preview day` を指定します。

```sh
npm install --no-save --package-lock=false sharp@0.35.5 three@0.180.0
blender --background --factory-startup --python-exit-code 1 --python models/build_bay.py -- final all edit
node tools/pack-coast.mjs .sites-runtime/aster skies
```

表面素材を変更する場合だけ、上の表の各ページから次の元ファイルをダウンロードし、同じフォルダーの直下に置きます。ファイル名には作品ページの URL の末尾と同じ ID を使用します。

- 舗装は 2K、桟橋は 1K の JPG です。両方とも `diff`、`nor_gl`、`rough` の3枚を使います。例として `concrete_floor_worn_02_nor_gl_2k.jpg` が必要です。
- 汚れと金属は `dirty_concrete_diff_1k.jpg`、`blue_metal_plate_diff_1k.jpg`、`blue_metal_plate_rough_1k.jpg` を使います。

Node.js 22.12 以降で、元ファイルを置いたフォルダーへのパスを指定します。以下では `source-images` を例にしています。

```sh
node tools/pack-coast.mjs ./source-images materials
```

[変換スクリプト](tools/pack-coast.mjs) はパノラマを対数符号化し、水平線から上へ22.5度の範囲は元の画素を残します。上空と足元の行数を減らし、配信用には横8192 × 縦1024の WebP に収めます。タッチ端末やテクスチャサイズに制限のある端末には、横4096 × 縦512の `-mobile.webp` を配信します。[読み込み処理](public/src/radiance.js) が角度と光量を復元し、画面に見える背景と物体の反射に使います。

舗装と桟橋では、色と表面の情報を別々に保存します。`-surface` の赤・緑チャンネルは法線の向き、青チャンネルは粗さです。`salt.webp` は各シェーダーで参照する汚れと摩耗のマスクです。
