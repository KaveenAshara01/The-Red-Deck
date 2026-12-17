from PIL import Image
import glob, os, subprocess
files=glob.glob('content/*.png')
names=['crispy-chicken','chicken-platter','grilled-prawns','tropical-cooler','blue-cooler','steak','red-deck-logo']
for f,n in zip(files,names):
 im=Image.open(f); im.thumbnail((1200,1200)); im.save('public/assets/images/'+n+'.webp','WEBP',quality=82,method=6)
import imageio_ffmpeg
ff=imageio_ffmpeg.get_ffmpeg_exe()
vids=glob.glob('content/*.mp4')
for i,f in enumerate(vids):
 subprocess.run([ff,'-y','-ss','2','-i',f,'-t','4','-vf','scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,setsar=1,fps=24','-an','-c:v','libx264','-preset','veryfast','-crf','27','-pix_fmt','yuv420p',f'public/assets/video/clip-{i}.mp4'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True)
with open('public/assets/video/clips.txt','w') as o:
 for i in range(len(vids)): o.write(f"file 'clip-{i}.mp4'\n")
subprocess.run([ff,'-y','-f','concat','-safe','0','-i','public/assets/video/clips.txt','-c','copy','-movflags','+faststart','public/assets/video/red-deck-hero.mp4'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True)
subprocess.run([ff,'-y','-ss','1','-i','public/assets/video/red-deck-hero.mp4','-frames:v','1','-q:v','3','public/assets/images/hero-poster.jpg'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=True)
for i in range(len(vids)): os.remove(f'public/assets/video/clip-{i}.mp4')
os.remove('public/assets/video/clips.txt')
