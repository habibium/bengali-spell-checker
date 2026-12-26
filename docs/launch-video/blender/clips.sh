#!/bin/sh
# Joins the rendered frames into the two clips the film uses. terracotta and end are rendered every third frame.
set -eu
cd "$(dirname "$0")"
out=../assets/clips
mkdir -p "$out" film/tmp
enc="-c:v libx264 -preset slow -crf 14 -pix_fmt yuv420p -g 15"
slow="minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1"
ffmpeg -v error -y -framerate 10 -i film/terracotta/%04d.jpg -vf "$slow,tpad=stop_mode=clone:stop=12" -frames:v 100 $enc film/tmp/0.mp4
ffmpeg -v error -y -framerate 7.5 -i film/end/%04d.jpg -vf "$slow,tpad=stop_mode=clone:stop=6" -frames:v 160 $enc "$out/end.mp4"
: > film/tmp/list.txt
echo "file '0.mp4'" >> film/tmp/list.txt
n=1
for shot in wood:15 chalk:15 kantha:15 rickshaw:15 wall:10 marigold:10 neon:10; do
  ffmpeg -v error -y -framerate 30 -i "film/${shot%:*}/%04d.jpg" -frames:v "${shot#*:}" $enc "film/tmp/$n.mp4"
  echo "file '$n.mp4'" >> film/tmp/list.txt
  n=$((n + 1))
done
ffmpeg -v error -y -f concat -i film/tmp/list.txt $enc "$out/worlds.mp4"
