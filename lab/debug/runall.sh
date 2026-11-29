#!/bin/bash
# Bateria completa com o código atual do projeto (11 processos por cenário). Só simula: não abre nem grava save.
#   bash lab/debug/runall.sh <pasta de saída>   (depois: node lab/debug/analyze.ts <pasta>; node lab/debug/report/build.cjs <pasta>)
cd "$(dirname "$0")/../.." || exit 1
O=$1; [ -n "$O" ] || { echo "uso: bash lab/debug/runall.sh <pasta>"; exit 1; }
mkdir -p "$O"; rm -f "${O:?}"/*.jsonl "${O:?}"/new_*.json; t0=$(date +%s)
N='--disable-warning=ExperimentalWarning'
for sc in clubs comeback hold roles synth attr gk; do
  for k in 0 1 2 3 4 5 6 7 8 9 10; do node $N lab/debug/battery.ts $sc $k/11 "$O/$sc.jsonl" 2>>"$O/err.txt" & done; wait; echo "$sc $(( $(date +%s)-t0 ))s"
done
for sc in comeback hold; do
  for k in 0 1 2 3 4 5 6 7 8 9 10; do TAC_ONLY=1 node $N lab/debug/battery.ts $sc $k/11 "$O/$sc-tac.jsonl" 2>>"$O/err.txt" & done; wait; echo "$sc-tac $(( $(date +%s)-t0 ))s"
done
# equilíbrio das funções em duas amostras independentes de 4000 jogos (a análise junta: 8000 por função)
(for off in 0 4000; do for k in 0 1 2 3 4 5 6 7 8 9 10; do SEEDOFF=$off node $N lab/debug/rolebal.ts $k/11 4000 "$O/roles-balance.jsonl" 2>>"$O/err.txt" & done; wait; done) &
for p in synth real realswap; do PART=$p OUT="$O/new_$p.json" node $N lab/debug/sides.ts 2>>"$O/err.txt" & done
wait; echo "fim $(( $(date +%s)-t0 ))s"
