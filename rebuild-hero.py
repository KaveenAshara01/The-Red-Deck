from pathlib import Path
import glob, subprocess
import imageio_ffmpeg

ff = imageio_ffmpeg.get_ffmpeg_exe()
source = Path('content/sunset-source.mp4')
out = Path('public/assets/video')
clips = [('6.0','3.0'), ('14.0','3.0'), ('21.5','3.0'), ('26.0','3.0')]
def run(args):
    subprocess.run([ff, '-hide_banner', '-loglevel', 'error', '-y', *args], check=True)
try:
    for i, (start, duration) in enumerate(clips):
        run(['-ss', start, '-i', str(source), '-t', duration, '-vf', 'transpose=2,scale=1280:720,setsar=1,fps=24', '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '26', '-pix_fmt', 'yuv420p', str(out / f'hero-part-{i}.mp4')])
    listing = out / 'hero-parts.txt'
    listing.write_text(''.join(f"file 'hero-part-{i}.mp4'\n" for i in range(len(clips))), encoding='utf-8')
    run(['-f', 'concat', '-safe', '0', '-i', str(listing), '-c', 'copy', '-movflags', '+faststart', str(out / 'red-deck-hero-wide.mp4')])
    run(['-ss','1','-i',str(out / 'red-deck-hero-wide.mp4'),'-frames:v','1','-q:v','3','public/assets/venue/hero-wide-poster.jpg'])
finally:
    for p in out.glob('hero-part-*.mp4'): p.unlink(missing_ok=True)
    (out / 'hero-parts.txt').unlink(missing_ok=True)
