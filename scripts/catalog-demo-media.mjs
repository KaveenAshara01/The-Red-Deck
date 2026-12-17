import { readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
const folders=['assets/food','assets/drinks','assets/gallery','assets/venue','assets/video'];
const paths=[];
for (const folder of folders) {
 for (const name of (await readdir(join('public',folder))).sort()) {
  if (!/\.(webp|jpg|mp4)$/i.test(name)) continue;
  const file=join('public',folder,name), info=await stat(file);
  if(info.isFile() && info.size<=25*1024*1024)paths.push('/'+folder+'/'+name);
 }
}
await writeFile('src/server/demo-media.json',JSON.stringify(paths,null,2)+'\n');
