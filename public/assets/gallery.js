fetch('/api/gallery',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(data=>{
 const grid=document.querySelector('.photo-grid');if(!grid || !Array.isArray(data?.images))return;
 for(const image of data.images.slice().reverse()){if(typeof image.path!=='string'||!/^\/assets\/uploads\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(image.path))continue;const figure=document.createElement('figure');figure.className='visible';const img=document.createElement('img');img.src=image.path;img.alt='A moment at The Red Deck';img.loading='lazy';img.decoding='async';figure.append(img);grid.prepend(figure)}
}).catch(()=>{});
