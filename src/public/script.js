const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let user = null;
let currentRide = null;
let pendingRequestCount = 0;
let unreadBookingCount = 0;
const routes = ['home','find','login','register','dashboard','offer','offered','bookings','requests','profile'];
function notice(message, success = false) { const el=$('#notice'); el.textContent=message; el.className=`alert alert-${success?'success':'danger'}`; el.setAttribute('role',success?'status':'alert'); window.scrollTo(0,0); }
async function api(url, method='GET', body) { const r=await fetch(url,{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin'}); let data; try { data=await r.json(); } catch { throw Error('Server returned an invalid response'); } if(!r.ok) throw Error(data.error||'Request failed'); return data; }
const data = form => Object.fromEntries(new FormData(form));
const field = (label,name,type='text',value='',extra='required',column='col-md-6') => `<div class="${column}"><label class="form-label" for="${name}">${label}</label><input class="form-control" id="${name}" name="${name}" type="${type}" value="${esc(value)}" ${extra}></div>`;
const textarea = (label,name,value='') => `<div class="col-12"><label class="form-label" for="${name}">${label}</label><textarea class="form-control" id="${name}" name="${name}" maxlength="1000">${esc(value)}</textarea></div>`;
const badge = status => `<span class="badge text-bg-${({pending:'warning',accepted:'success',rejected:'danger',cancelled:'secondary',active:'primary',completed:'secondary'})[status]||'secondary'}">${esc(status).toUpperCase()}</span>`;
const btn = (label,action,id,style='primary') => `<button type="button" class="btn btn-sm btn-${style} me-1 mb-1" data-action="${action}" data-id="${esc(id)}">${label}</button>`;
const formatDate = value => { const day=String(value||'').slice(0,10); const date=new Date(`${day}T12:00:00Z`); return Number.isNaN(date.getTime())?day:new Intl.DateTimeFormat('en-PK',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(date); };
const formatTime = value => String(value||'').slice(0,5);
const money = value => Number(value||0).toLocaleString('en-PK',{minimumFractionDigits:0,maximumFractionDigits:2});
const emptyState = (title,message,action='') => `<div class="empty-state"><div class="empty-icon" aria-hidden="true">↗</div><h2>${title}</h2><p>${message}</p>${action}</div>`;
function nav() { const page=location.hash.slice(1)||'home'; const items=user?[['dashboard','Dashboard'],['find','Find Rides'],['offer','Offer a Ride'],['offered','My Offered Rides'],['bookings','My Bookings'],['requests','Booking Requests'],['profile','Profile'],['logout','Logout']]:[['home','Home'],['find','Find Rides'],['login','Login'],['register','Register']]; $('#navItems').innerHTML=items.map(([key,label])=>{const active=key===page?' active':'';const cta=key===(user?'offer':'register')?' nav-cta':'';const count=key==='requests'?pendingRequestCount:key==='bookings'?unreadBookingCount:0;const badge=count?` <span class="nav-count" aria-label="${count} ${key==='requests'?'pending requests':'booking updates'}">${count}</span>`:'';return `<a class="nav-link${active}${cta}" href="#${key}"${active?' aria-current="page"':''}>${label}${badge}</a>`;}).join(''); }
const bookingSeenKey = () => `unipool-booking-seen-${user.id}`;
function seenBookings() { try { const saved=JSON.parse(localStorage.getItem(bookingSeenKey())||'[]'); return new Set(Array.isArray(saved)?saved.map(String):[]); } catch { return new Set(); } }
function updateBookingNotice(rows=[]) {
  const seen=user?seenBookings():new Set();
  const unseen=user?rows.filter(b=>['accepted','rejected'].includes(b.status)&&!seen.has(String(b.id))):[];
  const previousCount=unreadBookingCount;
  unreadBookingCount=unseen.length;
  const banner=$('#bookingUpdates');
  banner.classList.toggle('d-none',!unreadBookingCount);
  if(unreadBookingCount) $('#bookingUpdateText').textContent=unreadBookingCount===1?`Your request for ${unseen[0].start_location} → ${unseen[0].destination} was ${unseen[0].status}.`:`You have ${unreadBookingCount} booking updates.`;
  if(previousCount!==unreadBookingCount)nav();
}
function markBookingUpdatesSeen(rows) {
  if(!user)return;
  const seen=seenBookings();
  rows.filter(b=>['accepted','rejected'].includes(b.status)).forEach(b=>seen.add(String(b.id)));
  try { localStorage.setItem(bookingSeenKey(),JSON.stringify([...seen])); } catch {}
  updateBookingNotice(rows);
}
async function refreshBookingUpdates() {
  if(!user)return;
  const rows=await api('/api/bookings/my');
  if(location.hash==='#bookings') { await bookings(rows); return; }
  updateBookingNotice(rows);
}
async function init() { try { user=await api('/api/auth/me'); } catch { user=null; } nav(); api('/api/version').then(v=>$('#version').textContent=v.label).catch(()=>{}); await render(); if(user){api('/api/bookings/requests').then(rows=>{pendingRequestCount=rows.filter(r=>r.status==='pending').length;nav();}).catch(()=>{});refreshBookingUpdates().catch(()=>{});} setInterval(()=>refreshBookingUpdates().catch(()=>{}),30000); }
async function render() { $('#notice').className='alert d-none'; const page=location.hash.slice(1)||'home'; if(!routes.includes(page)&&page!=='logout') { location.hash='home'; return; } if(page==='logout') { await api('/api/auth/logout','POST'); user=null; pendingRequestCount=0; updateBookingNotice(); location.hash='home'; return; } if(!user && !['home','find','login','register'].includes(page)) { location.hash='login'; return; } if(user && ['login','register'].includes(page)) { location.hash='dashboard'; return; } nav(); $('#content').innerHTML='<p class="loading-copy">Loading UniPool…</p>'; try { if(page==='home') return home(); if(page==='login') return login(); if(page==='register') return register(); if(page==='find') return await find(); if(page==='dashboard') return await dashboard(); if(page==='offer') return rideForm(); if(page==='offered') return await offered(); if(page==='bookings') return await bookings(); if(page==='requests') return await requests(); if(page==='profile') return await profile(); } catch(e) { $('#content').innerHTML=''; notice(e.message); } }
function home() {
  $('#content').innerHTML=`
    <section class="landing-hero">
      <div class="row align-items-center g-4">
        <div class="col-lg-7">
          <span class="eyebrow">A better way to campus</span>
          <h1 class="hero-title">Campus rides, <span>made easier.</span></h1>
          <p class="hero-copy">Find a seat with a fellow student or share the spare seats in your car. Plan the journey together, one ride at a time.</p>
          <div class="hero-actions"><a href="#find" class="btn btn-primary btn-lg">Find a ride <span aria-hidden="true">→</span></a><a href="#${user?'offer':'register'}" class="btn btn-outline-light btn-lg">${user?'Offer a ride':'Get started'}</a></div>
          <p class="hero-note"><span class="hero-note-dot" aria-hidden="true"></span> Built around the everyday student commute</p>
        </div>
        <div class="col-lg-5">
          <div class="journey-preview" aria-label="Illustration of a route to campus">
            <div class="preview-top"><span class="preview-label">Your next journey</span><span class="preview-pill">Share the ride</span></div>
            <div class="preview-route"><div class="preview-stop"><small>Pick up</small><strong>Your neighborhood</strong></div><div class="preview-stop"><small>Drop off</small><strong>Campus</strong></div></div>
            <div class="preview-bottom"><span>One route. More possibilities.</span><span aria-hidden="true">↗</span></div>
          </div>
        </div>
      </div>
    </section>
    <section class="how-section" aria-labelledby="how-title">
      <div class="section-heading"><p class="section-kicker">Simple from start to finish</p><h2 id="how-title">How UniPool works</h2><p>Everything you need to arrange a shared ride in a few clear steps.</p></div>
      <div class="row g-3">
        <div class="col-md-4"><div class="card step-card"><span class="step-number">01</span><h3>Explore rides</h3><p>Search by starting point, destination, or travel date to find a journey that fits.</p></div></div>
        <div class="col-md-4"><div class="card step-card"><span class="step-number">02</span><h3>Request a seat</h3><p>Choose the ride and send a request to the driver for the seats you need.</p></div></div>
        <div class="col-md-4"><div class="card step-card"><span class="step-number">03</span><h3>Travel together</h3><p>The driver accepts your request, and your confirmed booking appears in My Bookings.</p></div></div>
      </div>
    </section>
    <section class="landing-cta"><div><h2>Driving to campus?</h2><p>Offer your spare seats and make the journey easier for someone else.</p></div><a class="btn btn-primary" href="#${user?'offer':'register'}">${user?'Offer a ride':'Create an account'}</a></section>`;
}
function login() { $('#content').innerHTML=`<div class="card card-body shadow-sm mx-auto" style="max-width:520px"><h2>Login</h2><form id="loginForm" class="row g-3">${field('Email','email','email')}${field('Password','password','password')}<div><button class="btn btn-primary">Login</button></div></form><p class="mt-3">New here? <a href="#register">Register</a></p></div>`; $('#loginForm').onsubmit=async e=>{e.preventDefault();try { const result=await api('/api/auth/login','POST',data(e.target)); user=result.user; nav(); location.hash='dashboard'; refreshBookingUpdates().catch(()=>{}); } catch(x){notice(x.message);} }; }
function register() { $('#content').innerHTML=`<div class="card card-body shadow-sm mx-auto" style="max-width:650px"><h2>Register</h2><form id="registerForm" class="row g-3">${field('Full Name','name')}${field('Email Address','email','email')}${field('Phone Number','phone','tel')}${field('University Name','university')}${field('Password (8+ characters)','password','password','','required minlength="8"')}${field('Confirm Password','confirm_password','password','','required minlength="8"')}<div><button class="btn btn-primary">Register</button></div></form></div>`; $('#registerForm').onsubmit=async e=>{e.preventDefault();try{await api('/api/auth/register','POST',data(e.target));location.hash='login';setTimeout(()=>notice('Registration successful. Please log in.',true),0);}catch(x){notice(x.message);}}; }
const locationLists = '<datalist id="startSuggestions"></datalist><datalist id="destinationSuggestions"></datalist>';
async function loadLocationSuggestions() {
  const locations=await api('/api/rides/locations');
  for(const [id,values] of [['startSuggestions',locations.starts],['destinationSuggestions',locations.destinations]]) {
    const list=$('#'+id);
    if(list) list.innerHTML=values.map(value=>`<option value="${esc(value)}"></option>`).join('');
  }
}
async function find() {
  $('#content').innerHTML=`<div class="page-heading"><h1>Find a ride</h1><p>Search for a journey that works with your schedule.</p></div>
    <form id="search" class="card search-panel"><div class="row g-3">
      ${field('Starting location','start','text','','list="startSuggestions"','col-md-4')}
      ${field('Destination','destination','text','','list="destinationSuggestions"','col-md-4')}
      ${field('Travel date','date','date','','','col-md-4')}
      <div class="col-12 search-hint">Start typing to see places from available rides. You can also type your own location.</div>
      <div class="col-12 search-actions"><button class="btn btn-primary" type="submit">Search rides</button><button class="btn btn-outline-secondary" type="reset">Clear filters</button></div>
    </div>${locationLists}</form><div class="result-heading"><span id="resultCount" aria-live="polite">Loading rides…</span></div><div id="activeFilters" class="active-filters d-none"></div><div id="rideList" class="row g-3"></div><div id="details"></div>`;
  $('#search').onsubmit=e=>{e.preventDefault();loadRides();};
  $('#search').onreset=()=>setTimeout(loadRides,0);
  loadLocationSuggestions().catch(()=>{});
  await loadRides();
}
function rideCard(r) {
  const ownRide=user&&Number(r.driver_id)===Number(user.id);
  const action=ownRide?'<a href="#offered" class="btn btn-primary">Manage ride</a>':user?`<button type="button" class="btn btn-primary" data-action="join" data-id="${esc(r.id)}">Request a seat</button>`:'<a href="#login" class="btn btn-primary">Log in to request</a>';
  const initial=esc(String(r.driver_name||'S').trim().slice(0,1).toUpperCase());
  return `<div class="col-md-6 col-xl-4"><article class="card ride-card">
    <div class="ride-card-top"><span class="availability-pill">${esc(r.available_seats)} ${Number(r.available_seats)===1?'seat':'seats'} left</span><span class="ride-price">Rs. ${money(r.price_per_seat)}<small>per seat</small></span></div>
    <h2 class="ride-route">${esc(r.start_location)} <span class="ride-route-arrow" aria-hidden="true">→</span> ${esc(r.destination)}</h2>
    <div class="ride-meta"><span>${esc(formatDate(r.travel_date))}</span><span>${esc(formatTime(r.departure_time))}</span><span>${esc(r.vehicle_details)}</span></div>
    <div class="ride-driver"><span class="avatar" aria-hidden="true">${initial}</span><span>Offered by <strong>${esc(r.driver_name)}</strong></span></div>
    <div class="ride-actions"><button type="button" class="btn btn-outline-primary" data-action="details" data-id="${esc(r.id)}">View details</button>${action}</div>
  </article></div>`;
}
function showActiveFilters(form) {
  const filters=data(form);
  const chips=[['start','From'],['destination','To'],['date','Date']].filter(([key])=>filters[key]?.trim()).map(([key,label])=>`<span class="filter-chip">${label}: ${esc(filters[key].trim())}</span>`);
  const row=$('#activeFilters');
  if(!row)return;
  row.classList.toggle('d-none',!chips.length);
  row.innerHTML=chips.length?chips.join('')+'<button class="btn btn-sm btn-link" type="button" data-action="clearSearch">Clear all</button>':'';
}
async function loadRides(){
  const form=$('#search'); if(!form)return;
  showActiveFilters(form);
  const q=new URLSearchParams(data(form));
  try {
    const rides=await api('/api/rides?'+q);
    if(!$('#rideList'))return;
    $('#resultCount').textContent=`${rides.length} ${rides.length===1?'ride':'rides'} found`;
    $('#rideList').innerHTML=rides.length?rides.map(rideCard).join(''):`<div class="col-12">${emptyState('No rides found','Try a different location or date, or clear your filters to see all upcoming rides.','<button class="btn btn-primary" type="button" data-action="clearSearch">Clear filters</button>')}</div>`;
  } catch(e) { if($('#rideList'))$('#rideList').innerHTML=''; notice(e.message); }
}
async function dashboard(){const [offered,booked,requests]=await Promise.all([api('/api/rides/my'),api('/api/bookings/my'),api('/api/bookings/requests')]);const pending=requests.filter(r=>r.status==='pending');pendingRequestCount=pending.length;nav();const upcoming=offered.filter(r=>r.status==='active'&&String(r.travel_date).slice(0,10)>=new Date().toISOString().slice(0,10));$('#content').innerHTML=`<div class="page-heading"><h1>Welcome back, ${esc(user.name)}</h1><p>Your rides and requests at a glance.</p></div><div class="row g-3 mb-4">${[['Rides Offered',offered.length],['Rides Booked',booked.length],['Pending Requests',pending.length],['Upcoming Rides',upcoming.length]].map(([a,b])=>`<div class="col-sm-6 col-lg-3"><div class="card stats-card"><span class="muted">${a}</span><strong>${b}</strong></div></div>`).join('')}</div><div class="d-flex flex-wrap gap-2"><a class="btn btn-primary" href="#find">Find rides</a><a class="btn btn-outline-primary" href="#offer">Offer a ride</a>${pending.length?'<a class="btn btn-outline-secondary" href="#requests">Review requests</a>':''}</div>`;}
function rideForm(r){
  const edit=!!r;
  $('#content').innerHTML=`<h2>${edit?'Edit Ride':'Offer a Ride'}</h2><form id="rideForm" class="card card-body shadow-sm row g-3"><div class="row g-3">${field('Starting Location','start_location','text',r?.start_location,'required list="startSuggestions"')}${field('Destination','destination','text',r?.destination,'required list="destinationSuggestions"')}${field('Travel Date','travel_date','date',r?.travel_date,`required min="${new Date().toISOString().slice(0,10)}"`)}${field('Departure Time','departure_time','time',r?.departure_time?.slice(0,5))}${field('Total Available Seats','total_seats','number',r?.total_seats,'required min="1" max="8"')}${field('Price Per Seat (Rs.)','price_per_seat','number',r?.price_per_seat,'required min="0" max="999999" step="0.01"')}${field('Vehicle Model','vehicle_details','text',r?.vehicle_details)}${textarea('Additional Description','description',r?.description)}<div class="col-12"><button class="btn btn-primary">${edit?'Save Changes':'Publish Ride'}</button></div></div>${locationLists}</form>`;
  loadLocationSuggestions().catch(()=>{});
  $('#rideForm').onsubmit=async e=>{e.preventDefault();try{await api(edit?`/api/rides/${r.id}`:'/api/rides',edit?'PUT':'POST',data(e.target));location.hash='offered';setTimeout(()=>notice(edit?'Ride updated':'Ride published',true),0);}catch(x){notice(x.message);}};
}
async function offered(){const rides=await api('/api/rides/my');$('#content').innerHTML=`<h2>My Offered Rides</h2><div class="table-responsive"><table class="table table-striped"><thead><tr><th>ID</th><th>Route</th><th>Date</th><th>Time</th><th>Seats</th><th>Price</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rides.map(r=>`<tr><td>${r.id}</td><td>${esc(r.start_location)} → ${esc(r.destination)}</td><td>${esc(r.travel_date)}</td><td>${esc(r.departure_time)}</td><td>${r.available_seats}/${r.total_seats}</td><td>Rs. ${esc(r.price_per_seat)}</td><td>${badge(r.status)}</td><td>${btn('Details','details',r.id,'outline-primary')}${r.status==='active'?btn('Edit','edit',r.id,'secondary')+btn('Cancel','cancelRide',r.id,'danger'):''}${btn('Requests','rideRequests',r.id)}</td></tr>`).join('')}</tbody></table></div><div id="details"></div>`;}
async function bookings(rows){
  rows ??= await api('/api/bookings/my');
  const notes={pending:'Waiting for the driver to respond.',accepted:'Your seats are confirmed.',rejected:'The driver could not accept this request.',cancelled:'This booking was cancelled.'};
  $('#content').innerHTML=`<div class="page-heading"><h1>My bookings</h1><p>Track your requests and confirmed journeys in one place.</p></div>
    ${rows.length?`<div class="status-list">${rows.map(b=>`<article class="card status-card"><div class="status-card-main">${badge(b.status)}<h2>${esc(b.start_location)} <span class="ride-route-arrow" aria-hidden="true">→</span> ${esc(b.destination)}</h2><p>${esc(formatDate(b.travel_date))} at ${esc(formatTime(b.departure_time))} · ${esc(b.seats_requested)} ${Number(b.seats_requested)===1?'seat':'seats'} · Rs. ${money(Number(b.price_per_seat)*Number(b.seats_requested))}</p><p class="status-detail">Driver: ${esc(b.driver_name)}${b.driver_phone?' · '+esc(b.driver_phone):''}</p></div><div class="status-card-actions"><span class="status-note">${notes[b.status]||''}</span>${['pending','accepted'].includes(b.status)?`<button type="button" class="btn btn-sm btn-outline-danger" data-action="cancelBooking" data-id="${esc(b.id)}">Cancel booking</button>`:''}</div></article>`).join('')}</div>`:emptyState('No bookings yet','Find a ride to campus and send your first seat request.','<a href="#find" class="btn btn-primary">Find rides</a>')}`;
  markBookingUpdatesSeen(rows);
}
async function requests(rideId){
  const all=await api('/api/bookings/requests');
  pendingRequestCount=all.filter(b=>b.status==='pending').length; nav();
  const rows=all.filter(b=>!rideId||String(b.ride_id)===String(rideId)).sort((a,b)=>Number(b.status==='pending')-Number(a.status==='pending'));
  $('#content').innerHTML=`<div class="page-heading"><h1>Booking requests</h1><p>${pendingRequestCount?`${pendingRequestCount} ${pendingRequestCount===1?'request needs':'requests need'} your response.`:'You are all caught up.'}</p></div>
    ${rows.length?`<div class="status-list">${rows.map(b=>`<article class="card status-card"><div class="status-card-main">${badge(b.status)}<h2>${esc(b.passenger_name)} requested ${esc(b.seats_requested)} ${Number(b.seats_requested)===1?'seat':'seats'}</h2><p>${esc(b.start_location)} <span class="ride-route-arrow" aria-hidden="true">→</span> ${esc(b.destination)} · ${esc(formatDate(b.travel_date))}</p><p class="status-detail">Contact: ${esc(b.passenger_phone)}${b.message?` · Message: “${esc(b.message)}”`:''}</p></div><div class="status-card-actions">${b.status==='pending'?`<button type="button" class="btn btn-sm btn-primary" data-action="accept" data-id="${esc(b.id)}">Accept request</button><button type="button" class="btn btn-sm btn-outline-danger" data-action="reject" data-id="${esc(b.id)}">Decline</button>`:`<span class="status-note">${esc(b.status)} request</span>`}</div></article>`).join('')}</div>`:emptyState('No requests yet','When someone requests a seat in your ride, it will appear here.','<a href="#offered" class="btn btn-primary">My offered rides</a>')}`;
}
async function profile(){const u=await api('/api/users/profile');$('#content').innerHTML=`<h2>My Profile</h2><div class="card card-body shadow-sm"><p>Account ID: ${u.id}</p><p>Email: ${esc(u.email)}</p><form id="profileForm" class="row g-3">${field('Full Name','name','text',u.name)}${field('Phone Number','phone','tel',u.phone)}${field('University','university','text',u.university)}<div class="col-12"><button class="btn btn-primary">Save Profile</button></div></form></div>`;$('#profileForm').onsubmit=async e=>{e.preventDefault();try{user=await api('/api/users/profile','PUT',data(e.target));notice('Profile saved',true);}catch(x){notice(x.message);}};}
document.addEventListener('click',async e=>{const target=e.target.closest('[data-action]');if(!target)return;const {action,id}=target.dataset;if(action==='clearSearch'){const form=$('#search');if(form)form.reset();return;}try{if(action==='details'){const r=await api('/api/rides/'+id);const box=$('#details')||$('#content');box.innerHTML=`<div class="card card-body shadow-sm mt-3"><h3>Ride #${r.id}</h3><p>${esc(r.start_location)} → ${esc(r.destination)} · ${esc(r.travel_date)} ${esc(r.departure_time)}</p><p>Driver: ${esc(r.driver_name)} ${r.account_driver_phone?'· '+esc(r.account_driver_phone):''}</p><p>Vehicle: ${esc(r.vehicle_details)} · Rs. ${esc(r.price_per_seat)}/seat · ${r.available_seats} seats</p><p>${esc(r.description)}</p></div>`;box.scrollIntoView({behavior:'smooth'});}else if(action==='join'){if(!user){location.hash='login';return;}currentRide=await api('/api/rides/'+id);const box=$('#details');box.innerHTML=`<div class="card card-body shadow-sm mt-3"><h3>Request to Join: ${esc(currentRide.start_location)} → ${esc(currentRide.destination)}</h3><form id="joinForm" class="row g-3">${field('Number of Seats','seats_requested','number','1',`required min="1" max="${currentRide.available_seats}"`)}${textarea('Message (optional)','message')}<div class="col-12"><button class="btn btn-primary">Send Request</button></div></form></div>`;box.scrollIntoView({behavior:'smooth'});$('#joinForm').onsubmit=async ev=>{ev.preventDefault();try{await api(`/api/rides/${id}/join`,'POST',data(ev.target));notice('Request sent. The driver must accept it.',true);await loadRides();$('#details').innerHTML='';}catch(x){notice(x.message);}};}else if(action==='edit'){rideForm(await api('/api/rides/'+id));}else if(action==='cancelRide'){if(!confirm('Cancel this ride?'))return;await api('/api/rides/'+id,'DELETE');await offered();notice('Ride cancelled',true);}else if(action==='rideRequests'){await requests(id);}else if(['accept','reject','cancelBooking'].includes(action)){if(action==='cancelBooking'&&!confirm('Cancel this booking?'))return;await api(`/api/bookings/${id}/${action==='cancelBooking'?'cancel':action}`,'PUT');if(action==='cancelBooking')await bookings();else await requests();notice('Booking updated',true);}}catch(x){notice(x.message);}});
window.addEventListener('hashchange',render);init();
