#!/usr/bin/env bash
# Usage: rotate.sh <dir> <keep>

dir=$1
keep=$2

for file in $(ls -t $dir/*.log | tail -n +$keep); do
  rm $file
done
