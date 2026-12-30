#!/bin/zsh
# Joins the filmed scenes and lays the music under them: tools/cut.sh <wide|tall> <film folder> <music.mp3> <out.mp4> [start of music]
set -e; s=$1; f=$2; m=$3; o=$4; at=${5:-4.476}
[[ $s == tall ]] && order=(fast day zoom check chat rewind assets end) || order=(fast day zoom check chat rewind assets share end)
for n in $order; do echo "file '$f/$s-$n.mp4'"; done > $f/$s.txt
d=0; for n in $order; do d=$((d + $(ffprobe -v error -show_entries format=duration -of csv=p=0 $f/$s-$n.mp4))); done
ffmpeg -v error -y -f concat -safe 0 -i $f/$s.txt -ss $at -t $d -i $m -filter_complex "[1:a]afade=t=in:d=0.08,afade=t=out:st=$((d - 1.4)):d=1.4,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]" -map 0:v -map '[a]' -c:v libx264 -preset slow -crf 17 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 192k -t $d -movflags +faststart $o
ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height -of default=nw=1 $o
