"""Rebuild the hero directly from the source clips, avoiding repeated encoding."""
from pathlib import Path
import subprocess
import imageio_ffmpeg

ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
output = Path('public/assets/video/red-deck-hero-quality.mp4')
grade = 'eq=contrast=1.025:brightness=0.018:saturation=1.035:gamma=1.075,colorbalance=rs=0.025:gs=0.005:bs=-0.015:rm=0.012:bm=-0.008'
normal = 'scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,setsar=1,fps=24'
filters = (
    '[0:v]split=3[s1][s2][s3];[1:v]split=2[m1][m2];'
    f'[s1]trim=start=6:end=9,setpts=PTS-STARTPTS,transpose=2,{normal}[a];'
    f'[s2]trim=start=21.5:end=24.5,setpts=PTS-STARTPTS,transpose=2,{normal}[b];'
    f'[s3]trim=start=26:end=29,setpts=PTS-STARTPTS,transpose=2,{normal}[c];'
    f'[m1]trim=start=11:end=13.5,setpts=PTS-STARTPTS,{normal}[d];'
    f'[m2]trim=start=19:end=21.5,setpts=PTS-STARTPTS,{normal}[e];'
    f'[2:v]trim=start=34:end=36.5,setpts=PTS-STARTPTS,{normal}[f];'
    f'[a][b][c][d][e][f]concat=n=6:v=1:a=0,{grade},format=yuv420p[out]'
)
subprocess.run([ffmpeg, '-hide_banner', '-loglevel', 'error', '-y',
                '-i', 'content/sunset-source.mp4', '-i', 'content/music-source.mp4',
                '-i', 'content/oktoberfest-source.mp4', '-filter_complex', filters,
                '-map', '[out]', '-an', '-c:v', 'libx264', '-preset', 'slow',
                '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(output)], check=True)
