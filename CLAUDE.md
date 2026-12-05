# CLAUDE.md

構造化テキストのシステム（入力言語の正本・解決器・生成器・出力器）である。
何を持つかは [README.md](README.md)、次にやることと未解決問題は [MEMORY.md](MEMORY.md) にある。

## 変更したら通す

```sh
pnpm install --frozen-lockfile   # 初回のみ（Node 22.18 以降が必要）
npm run check                    # ER 定義の鮮度 → 生成物の鮮度 → 型検査 → 依存方向 → 単体テスト → 負テスト
```

- Actions（`.github/workflows/check.yml`）が、main への push と pull request で同じ `npm run check` を回す。
  main へ入れたら、その実行が通ったことを確かめる。
- 変更を入れるときは、同じコミットで [MEMORY.md](MEMORY.md) を更新する。

## 利用者との関係

- 利用者（`masaori/math` など）は、このリポジトリを submodule としてコミットを固定して読む
  （README の「利用者がこのシステムを読む形」）。main へ入れても、利用者が固定先を進めるまで利用者には効かない。
- 利用者の論文が使うもの（入力言語の型、生成器の CLI、`tsconfig.base.json`、`renderers/`）を変えたら、
  利用者のリポジトリで固定先をそのコミットへ進め、利用者の論文の検査（各論文の `npm run check`）が通ることを確かめる。
  固定先の進め方は利用者のリポジトリの決まりに従う（`masaori/math` では CLAUDE.md の「共通ツール」）。
