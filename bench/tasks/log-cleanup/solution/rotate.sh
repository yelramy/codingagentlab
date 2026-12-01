#!/usr/bin/env bash
# Usage: rotate.sh <dir> <keep>

if [ $# -ne 2 ] || [ ! -d "$1" ] || ! [[ $2 =~ ^[0-9]+$ ]]; then
  echo "Usage: rotate.sh <dir> <keep>" >&2
  exit 2
fi

ls -t "$1" | grep '\.log$' | tail -n +"$((10#$2 + 1))" | while IFS= read -r name; do
  rm -- "$1/$name"
done
exit 0
