const $ = s => document.querySelector(s);
const message = t => { $('#admin-message').textContent=t; };
const setFeedback = (element, text, error=false) => { element.textContent=text; element.classList.toggle('is-error',error); };
let data, month = new Date(), selected = '';
const localDay = epoch => new Date(epoch*1000+19800000).toISOString().slice(0,10);
const localTime = epoch => new Date(epoch*1000+19800000).toISOString().slice(11,16);
const dayStart = date => Date.parse(date+'T00:00:00+05:30')/1000;
async function action(body) { const r=await fetch('/api/admin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}); const result=await r.json(); if(!r.ok) throw new Error(result.error || 'Request failed'); return result; }
function record(container,text,buttonText,handler) { const row=document.createElement('div'); row.className='record'; const textNode=document.createElement('span');textNode.textContent=text;row.append(textNode);if(buttonText){const button=document.createElement('button');button.type='button';button.textContent=buttonText;const feedback=document.createElement('p');feedback.className='record-status';feedback.setAttribute('role','status');button.onclick=async()=>{button.disabled=true;setFeedback(feedback,'Working...');try{await handler();setFeedback(feedback,'')}catch(err){setFeedback(feedback,err.message||'Something went wrong.',true)}finally{button.disabled=false}};row.append(button,feedback)}container.append(row); }

function calendar() {
 const year=month.getFullYear(), m=month.getMonth(), calendar=$('#calendar'); calendar.replaceChildren();
 $('#calendar-title').textContent=month.toLocaleDateString('en-GB',{month:'long',year:'numeric'});
 for (const d of ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']) { const e=document.createElement('strong');e.textContent=d;calendar.append(e); }
 for(let i=0;i<new Date(year,m,1).getDay();i++) calendar.append(document.createElement('span'));
 for(let day=1;day<=new Date(year,m+1,0).getDate();day++) {
  const date=`${year}-${String(m+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`, start=dayStart(date), end=start+86400;
  const active=data.reservations.filter(r=>r.status==='CONFIRMED' && r.start_at<end && r.end_at>start);
  const points=[start,...active.map(r=>Math.max(start,r.start_at))];
  const peak=Math.max(0,...points.map(t=>active.filter(r=>r.start_at<=t&&r.end_at>t).reduce((sum,r)=>sum+r.party_size,0)));
  const capacity=data.venue?.max_guests||0, ratio=capacity?peak/capacity:0, b=document.createElement('button'); b.type='button'; b.textContent=String(day);b.title=`${peak} guests at peak`;
  if(!capacity || ratio>=.8)b.classList.add('red');else if(ratio>=.5)b.classList.add('yellow');
  if(data.blocks.some(x=>x.start_at<end&&x.end_at>start)){b.classList.add('blocked');b.title+='; blocked period';}
  if(date===selected)b.classList.add('selected'); b.onclick=()=>{selected=date;calendarView()};calendar.append(b);
 }
}
function updateCount(id,count){const el=document.querySelector(`[data-count="${id}"]`);if(el)el.textContent=`(${count})`;}
function calendarView(){calendar(); const list=$('#reservation-list');list.replaceChildren();updateCount('reservation-list',0);$('#selected-date').textContent=selected || 'Select a date';if(!selected)return;
 const start=dayStart(selected),end=start+86400; const items=data.reservations.filter(r=>r.start_at<end&&r.end_at>start);updateCount('reservation-list',items.length);
 if(!items.length){list.textContent='No reservations.';return;}
 for(const r of items) record(list,`${localDay(r.start_at)} ${localTime(r.start_at)} · ${r.customer_name} · ${r.phone} · ${r.party_size} guests · ${r.location} · ${r.status}${r.notes?' · '+r.notes:''}`,r.status==='CONFIRMED'?'Cancel reservation':null,async()=>{if(confirm('Cancel this reservation?')){await action({action:'cancel',id:r.id});await refresh();}});
}
async function refresh(){const r=await fetch('/api/admin',{cache:'no-store'});if(!r.ok){$('#login-screen').hidden=false;$('#admin-app').hidden=true;document.querySelector('.login-box').append($('#admin-message'));if(r.status!==401) message('Administration is temporarily unavailable. Please try again.');return;}data=await r.json();$('#login-screen').hidden=true;$('#admin-app').hidden=false;
 for(const [id,items] of [['blocks-list',data.blocks],['category-list',data.categories],['menu-list',data.items],['event-list',data.events],['ticket-list',data.tickets],['gallery-list',data.gallery]])updateCount(id,items.length);
 const f=$('#limits-form');f.elements.venue.value=data.venue.max_guests;for(const x of data.limits)f.elements[x.location].value=x.max_guests;
 const blocks=$('#blocks-list');blocks.replaceChildren();for(const b of data.blocks) record(blocks,`${localDay(b.start_at)} ${localTime(b.start_at)} – ${localDay(b.end_at)} ${localTime(b.end_at)} ${b.reason}`, 'Remove block',async()=>{await action({action:'unblock',id:b.id});await refresh();});
 const categorySelect=$('#menu-category'), previousCategory=categorySelect.value;categorySelect.replaceChildren(new Option('Select a category',''));for(const category of data.categories)categorySelect.add(new Option(category.name,category.id));if(data.categories.some(category=>category.id===previousCategory))categorySelect.value=previousCategory;
 const categoryList=$('#category-list');categoryList.replaceChildren();for(const category of data.categories)record(categoryList,category.name);
 const items=$('#menu-list');items.replaceChildren();for(const item of data.items)record(items,`${item.category} - ${item.name} - LKR ${(item.price_minor_units/100).toFixed(2)}`);
 const eventList=$('#event-list');eventList.replaceChildren();for(const event of data.events)record(eventList,`${event.title} - ${localDay(event.starts_at)} ${localTime(event.starts_at)} - ${event.ticket_capacity} tickets`);
 const gallery=$('#gallery-list');gallery.replaceChildren();for(const image of data.gallery){const row=document.createElement('div');row.className='gallery-admin-item';const thumb=document.createElement('img');thumb.src=image.path;thumb.alt='Gallery image';thumb.loading='lazy';const remove=document.createElement('button');remove.type='button';remove.textContent='Remove';const feedback=document.createElement('p');feedback.className='record-status';feedback.setAttribute('role','status');remove.onclick=async()=>{if(!confirm('Remove this image from the gallery?'))return;remove.disabled=true;try{await action({action:'remove_gallery',id:image.id});await refresh()}catch(err){setFeedback(feedback,err.message||'Could not remove image.',true);remove.disabled=false}};row.append(thumb,remove,feedback);gallery.append(row)}
 const ticketList=$('#ticket-list');ticketList.replaceChildren();for(const ticket of data.tickets)record(ticketList,`${ticket.event_title} - ${ticket.customer_name} - ${ticket.phone} - ${ticket.quantity} tickets - ${ticket.status}`,ticket.status==='CONFIRMED'?'Cancel tickets':null,async()=>{if(confirm('Cancel this ticket reservation?')){await action({action:'cancel_ticket',id:ticket.id});await refresh();}}); calendarView(); }
async function uploadImages(files) {
 if(files.length>8) throw new Error('Choose up to 8 images.');
 const paths=[];
 for(const file of files){
  if(file.size>5*1024*1024) throw new Error('Each image must be 5 MB or smaller.');
  const response=await fetch('/api/admin-upload',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});
  const result=await response.json();if(!response.ok)throw new Error(result.error||'Image upload failed.');paths.push(result.path);
 }
 return paths;
}
function bind(id,build){const form=$(id);const feedback=id==='#login-form'?$('#admin-message'):document.createElement('p');if(id!=='#login-form'){feedback.className='form-status';feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');const button=form.querySelector('button[type=submit], button:not([type])');button?.insertAdjacentElement('afterend',feedback)}form.addEventListener('submit',async e=>{e.preventDefault();setFeedback(feedback,'Working...');const submit=form.querySelector('button[type=submit], button:not([type])');if(submit)submit.disabled=true;try{const formData=new FormData(form);const values=Object.fromEntries(formData);if(id==='#menu-form'||id==='#event-form'||id==='#gallery-form') values.media=await uploadImages(formData.getAll('media').filter(file=>file instanceof File && file.size));await action(build(values));if(id!=='#limits-form')form.reset();await refresh();setFeedback(feedback,id==='#login-form'?'':'Saved successfully.');}catch(err){setFeedback(feedback,err.message||'Something went wrong.',true);}finally{if(submit)submit.disabled=false;}});}
bind('#login-form',x=>({action:'login',...x}));bind('#limits-form',x=>({action:'limits',venue:Number(x.venue),indoor:Number(x.indoor),outdoor:Number(x.outdoor),deck:Number(x.deck)}));bind('#block-form',x=>({action:'block',...x}));bind('#category-form',x=>({action:'category',name:x.name}));bind('#menu-form',x=>({action:'menu',...x,price:Math.round(Number(x.price)*100)}));bind('#event-form',x=>({action:'event',...x,capacity:Number(x.capacity)}));bind('#gallery-form',x=>({action:'gallery',media:x.media}));
$('#logout').onclick=async()=>{try{await action({action:'logout'});message('');await refresh()}catch(err){setFeedback($('#dashboard-message'),err.message||'Could not sign out.',true)}};$('#previous-month').onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()-1,1);calendarView()};$('#next-month').onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()+1,1);calendarView()};
refresh().catch(()=>message('Administration is not configured yet.'));

document.querySelectorAll('.admin-tab').forEach(button=>button.addEventListener('click',()=>{for(const tab of document.querySelectorAll('.admin-tab')){const active=tab===button;tab.classList.toggle('active',active);if(active)tab.setAttribute('aria-current','page');else tab.removeAttribute('aria-current');}for(const panel of document.querySelectorAll('[id^=panel-]'))panel.hidden=panel.id!==`panel-${button.dataset.tab}`;}));
