// 採点用の架空コード
function classify(score: number): string {
  // 未実行ブランチ用のコメント
  const normalized = Math.max(
    0,
    score,
  );

  if (normalized >= 80) {
    return "gold";
  } else {
    return "standard";
  }
}

console.log(classify(82));
console.log(classify(79));
