"""Create the muted homepage montage from existing Red Deck photos."""
from pathlib import Path
import subprocess
import tempfile
import os
import imageio_ffmpeg

ff = imageio_ffmpeg.get_ffmpeg_exe()
mobile = os.environ.get('HERO_MOBILE') == '1'
output = Path('public/assets/video/red-deck-montage-mobile.mp4' if mobile else 'public/assets/video/red-deck-montage.mp4')
scenes = [
    ('public/assets/gallery/restaurant-evening.webp', 3.5),
    ('public/assets/gallery/waterfront-aerial-clean.webp', 3.5),
    ('public/assets/gallery/bar-interior-relit.webp', 3.5),
    ('public/assets/gallery/dining-plate-relit.webp', 3.5),
    ('public/assets/gallery/live-band.webp', 3.5),
    ('public/assets/gallery/guitar-performance.webp', 3.5),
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
        # Keep the room moody while warming and lifting its brightest lamp tones.
        light = "curves=master='0/0 0.3/0.27 0.7/0.73 1/1',colorbalance=rh=0.11:gh=0.03:bh=-0.06," if i == 0 else ''
        visual = (f"scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080:x=(iw-ow)/2:y={crop_y},{light}"
                  f"zoompan=z='min(zoom+0.00035,1.04)':x='iw/2-(iw/zoom/2)':"
                  f"y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=24,trim=end_frame={frames},format=yuv420p")
        if mobile:
            # Show the entire image against a matching, blurred full-height backdrop.
            visual = (f"[0:v]{light}split=2[bg][photo];"
                      "[bg]scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,"
                      "gblur=sigma=28,eq=brightness=-0.10[back];"
                      "[photo]scale=720:1040:force_original_aspect_ratio=decrease[front];"
                      "[back][front]overlay=(W-w)/2:(H-h)/2,"
                      "zoompan=z='min(zoom+0.00025,1.025)':x='iw/2-(iw/zoom/2)':"
                      f"y='ih/2-(ih/zoom/2)':d=1:s=720x1280:fps=24,trim=end_frame={frames},format=yuv420p[out]")
            filter_args = ['-filter_complex', visual, '-map', '[out]']
        else:
            filter_args = ['-vf', visual]
        run([*inputs, '-t', str(duration), *filter_args, '-an', '-c:v', 'libx264',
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
    if not mobile:
        run(['-ss', '1', '-i', str(output), '-frames:v', '1', '-q:v', '2',
             'public/assets/venue/hero-montage-poster.jpg'])
