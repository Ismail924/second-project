#!/bin/bash
set -euo pipefail
hd=$(cd "$(dirname "$0")" && pwd)
in=$1
out=$2
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
echo "cc654b96733130bf5e1457b73c8d63ca68caf3b798cfd28df4d961af27c8bc05  $in" | sha256sum --check
g++ -std=c++17 -O3 -fopenmp "$hd/preview.cpp" -o "$tmp/editor"
node "$hd/silent.cjs" "$tmp/mute.aac"
ffmpeg -v error -i "$in" -an -vsync 0 -f rawvideo -pix_fmt rgb24 - | "$tmp/editor" | \
ffmpeg -v error -y -f rawvideo -pixel_format rgb24 -video_size 1320x2868 -framerate 30 -i - -i "$tmp/mute.aac" \
 -map 0:v:0 -map 1:a:0 -vf 'scale=886:1920:flags=lanczos:out_color_matrix=bt709,setsar=1,format=yuv420p' \
 -c:v libx264 -preset fast -profile:v high -level:v 4.0 -refs 3 -g 60 -color_primaries bt709 -colorspace bt709 -color_trc bt709 \
 -b:v 11M -maxrate 11M -minrate 11M -bufsize 22M -x264-params 'nal-hrd=cbr:force-cfr=1' -c:a copy -movflags +faststart "$out"
ffprobe -v error -show_entries stream=codec_name,avg_frame_rate,nb_frames,duration,width,height,channels,bit_rate -of compact "$out"
