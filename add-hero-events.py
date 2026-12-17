from pathlib import Path
import subprocess
import imageio_ffmpeg

ff = imageio_ffmpeg.get_ffmpeg_exe()
out = Path('public/assets/video')
clips = [(Path('content/music-source.mp4'), '11', '2.5'), (Path('content/music-source.mp4'), '19', '2.5'), (Path('content/oktoberfest-source.mp4'), '34', '2.5')]
def run(args): subprocess.run([ff, '-hide_banner', '-loglevel', 'error', '-y', *args], check=True)
try:
    for i,(source,start,duration) in enumerate(clips):
        filt = '[0:v]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,setsar=1,fps=24'
        run(['-ss',start,'-i',str(source),'-t',duration,'-filter_complex',filt,'-an','-c:v','libx264','-preset','medium','-crf','20','-pix_fmt','yuv420p',str(out / f'event-add-{i}.mp4')])
    listing=out/'event-parts.txt'
    listing.write_text("file 'red-deck-hero-wide.mp4'\n"+''.join(f"file 'event-add-{i}.mp4'\n" for i in range(len(clips))),encoding='utf-8')
    run(['-f','concat','-safe','0','-i',str(listing),'-c','copy','-movflags','+faststart',str(out/'red-deck-hero-fullbleed.mp4')])
finally:
    for p in out.glob('event-add-*.mp4'): p.unlink(missing_ok=True)
    (out/'event-parts.txt').unlink(missing_ok=True)
