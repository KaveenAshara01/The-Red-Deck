from pathlib import Path
import subprocess
import imageio_ffmpeg

ff = imageio_ffmpeg.get_ffmpeg_exe()
source = Path('public/assets/video/red-deck-hero-fullbleed.mp4')
out = Path('public/assets/video/red-deck-hero-graded.mp4')
# Remove the waterside aerial shot (3–6s); place the interior before music (12s).
grade = 'eq=contrast=1.025:brightness=0.018:saturation=1.035:gamma=1.075,colorbalance=rs=0.025:gs=0.005:bs=-0.015:rm=0.012:bm=-0.008'
filters = (
    '[0:v]split=3[a][b][c];'
    '[a]trim=start=0:end=3,setpts=PTS-STARTPTS[opening];'
    '[b]trim=start=6:end=12,setpts=PTS-STARTPTS[venue];'
    '[c]trim=start=12,setpts=PTS-STARTPTS[music];'
    f'[opening][venue][music]concat=n=3:v=1:a=0,{grade},format=yuv420p[out]'
)
subprocess.run([ff,'-hide_banner','-loglevel','error','-y','-i',str(source),'-filter_complex',filters,'-map','[out]','-an','-c:v','libx264','-preset','medium','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart',str(out)],check=True)
subprocess.run([ff,'-hide_banner','-loglevel','error','-y','-i',str(out),'-vf','scale=1080:-2','-an','-c:v','libx264','-profile:v','main','-level','3.1','-preset','slow','-crf','22','-pix_fmt','yuv420p','-movflags','+faststart','public/assets/video/red-deck-hero-mobile.mp4'],check=True)
subprocess.run([ff,'-hide_banner','-loglevel','error','-y','-ss','1','-i',str(out),'-frames:v','1','-q:v','3','public/assets/venue/hero-graded-poster.jpg'],check=True)

