"""Create the muted homepage montage from existing Red Deck photos."""
from pathlib import Path
import subprocess
import tempfile
import imageio_ffmpeg

ff = imageio_ffmpeg.get_ffmpeg_exe()
output = Path('public/assets/video/red-deck-montage.mp4')
scenes = [
    ('public/assets/gallery/restaurant-evening.webp', 3.5),
    ('public/assets/gallery/bar-interior-relit.webp', 3.5),
    ('public/assets/gallery/dining-plate-relit.webp', 3.5),
    ('public/assets/gallery/shared-table.webp', 3.5),
    ('public/assets/gallery/live-band.webp', 3.5),
    ('public/assets/gallery/celebration-guests.webp', 3.5),
]

def run(args):
    subprocess.run([ff, '-hide_banner', '-loglevel', 'error', '-y', *args], check=True)

with tempfile.TemporaryDirectory(prefix='red-deck-hero-') as temp:
    temp = Path(temp)
    parts = []
    for i, (source, duration) in enumerate(scenes):
        part = temp / f'scene-{i:02}.mp4'
        frames = round(duration * 24)
        inputs = ['-loop', '1', '-i', source]
        # A slow, centred push keeps movement smooth without obscuring the scene.
        crop_y = '(ih-oh)*0.22' if i >= len(scenes) - 2 else '(ih-oh)/2'
        light = 'eq=brightness=0.035:gamma=1.3:saturation=1.03,' if i == 0 else ''
        visual = (f"scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080:x=(iw-ow)/2:y={crop_y},{light}"
                  f"zoompan=z='min(zoom+0.00035,1.04)':x='iw/2-(iw/zoom/2)':"
                  f"y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=24,trim=end_frame={frames},format=yuv420p")
        run([*inputs, '-t', str(duration), '-vf', visual, '-an', '-c:v', 'libx264',
             '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', str(part)])
        parts.append(part)
    previous = parts[0]
    elapsed = scenes[0][1]
    for i in range(1, len(parts)):
        target = temp / f'blend-{i}.mp4'
        filters = ('[0:v]setpts=PTS-STARTPTS,fps=24,settb=AVTB[a];'
                   '[1:v]setpts=PTS-STARTPTS,fps=24,settb=AVTB[b];'
                   f'[a][b]xfade=transition=fade:duration=0.75:offset={elapsed - 0.75}[out]')
        run(['-filter_complex_threads', '1', '-i', str(previous), '-i', str(parts[i]),
             '-filter_complex', filters, '-map', '[out]', '-an', '-c:v', 'libx264',
             '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p', str(target)])
        previous = target
        elapsed += scenes[i][1] - 0.75
    run(['-i', str(previous), '-c', 'copy', '-movflags', '+faststart', str(output)])
    run(['-ss', '1', '-i', str(output), '-frames:v', '1', '-q:v', '2',
         'public/assets/venue/hero-montage-poster.jpg'])
