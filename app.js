(() => {
  'use strict';

  const KEY = 'reliantInspectionBook.v8';
  const OLD_KEYS = [
    'reliantInspectionBook.v7','reliantInspectionBook.v6','reliantInspectionBook.v5',
    'reliantInspectionBook.v3','reliantInspectionBook.v2'
  ];
  const $ = (s, root=document) => root.querySelector(s);
  const $$ = (s, root=document) => Array.from(root.querySelectorAll(s));
  const on = (sel, event, fn) => { const el=$(sel); if(el) el.addEventListener(event, fn); };
  const esc = (v='') => String(v ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const clone = obj => JSON.parse(JSON.stringify(obj || {}));
  const uid = p => `${p}-${Date.now()}-${Math.random().toString(16).slice(2)}`;

  let state;
  let calDate = new Date();
  let saveTimer = null;

  function todayISO(){ return ymd(new Date()); }
  function ymd(d){ return new Date(d.getTime() - d.getTimezoneOffset()*60000).toISOString().slice(0,10); }
  function addDays(iso,n){ const d=new Date((iso || todayISO()) + 'T00:00:00'); d.setDate(d.getDate()+n); return ymd(d); }
  function startOfWeek(d=new Date()){ const x=new Date(d); const day=x.getDay(); const diff=x.getDate()-day+(day===0?-6:1); x.setDate(diff); return ymd(x); }
  function fmtDate(iso){ if(!iso) return ''; const [y,m,d]=String(iso).split('-'); return `${Number(m)}/${Number(d)}/${y}`; }
  function isOpen(s=''){ return !['Passed','Completed','Failed','Canceled'].includes(String(s || 'Open')); }
  function statusClass(s=''){ return String(s || 'Open').replace(/[^a-z0-9]+/gi,'-'); }

  function buildInspectorContacts(inspections=[]){
    const seen = new Map();
    (inspections || []).forEach(r => {
      const source = String(r.inspector || r.time || '').trim();
      const name = String(r.inspector || '').trim() || extractInspector(source);
      if(!name) return;
      const agency = String(r.agency || '').trim();
      const key = `${agency}|${name}`.toLowerCase();
      if(!seen.has(key)) seen.set(key,{ id: uid('inspc'), agency, name, phone:'' });
    });
    return Array.from(seen.values()).sort((a,b)=>(a.agency+a.name).localeCompare(b.agency+b.name));
  }

  function extractInspector(text){
    const t = String(text || '').trim();
    const m = t.match(/\b([A-Z][A-Z]+|[A-Z][a-z]+)\s*$/);
    if(!m) return '';
    const word = m[1].toUpperCase();
    if(['AM','PM','TBD','OVERTIME'].includes(word)) return '';
    return m[1];
  }

  function normalize(raw){
    const fallback = clone(window.INSPECTION_SEED || {});
    const data = clone(raw || fallback);
    data.company = data.company || fallback.company || {};
    data.agencies = Array.isArray(data.agencies) && data.agencies.length ? data.agencies : (fallback.agencies || []);
    data.inspections = Array.isArray(data.inspections) ? data.inspections : (fallback.inspections || []);
    data.lookups = data.lookups || fallback.lookups || {};
    data.lookups.inspectionTypes = Array.isArray(data.lookups.inspectionTypes) && data.lookups.inspectionTypes.length ? data.lookups.inspectionTypes : ((fallback.lookups || {}).inspectionTypes || []);
    data.lookups.statuses = Array.isArray(data.lookups.statuses) && data.lookups.statuses.length ? data.lookups.statuses : ((fallback.lookups || {}).statuses || ['Open','Passed','Failed','Completed','Waiting/Delayed','Rescheduled','Canceled']);
    data.inspectors = Array.isArray(data.inspectors) ? data.inspectors : buildInspectorContacts(data.inspections);
    data.inspections.forEach((r,i)=>{ if(!r.id) r.id=uid('insp'); if(!r.status) r.status='Open'; });
    data.inspectors.forEach((r,i)=>{ if(!r.id) r.id=uid('inspc'); });
    return data;
  }

  function loadState(){
    try{
      let saved = localStorage.getItem(KEY);
      if(!saved){ for(const k of OLD_KEYS){ saved = localStorage.getItem(k); if(saved) break; } }
      return normalize(saved ? JSON.parse(saved) : null);
    }catch(e){
      console.error('State load failed. Using seed data.', e);
      return normalize(null);
    }
  }

  function saveState(show=false){
    try{
      localStorage.setItem(KEY, JSON.stringify(state));
      localStorage.setItem(KEY + '.lastAutosave', new Date().toISOString());
      if(show) showSaved();
    }catch(e){
      const el=$('#saveIndicator'); if(el) el.textContent='Save failed';
      console.error(e);
    }
  }
  function autosave(){
    const el=$('#saveIndicator'); if(el) el.textContent='Saving...';
    clearTimeout(saveTimer);
    saveTimer=setTimeout(()=>saveState(true), 200);
  }
  function showSaved(){
    const el=$('#saveIndicator'); if(!el) return;
    el.textContent='✓ Autosaved';
    el.classList.add('saved-pulse');
    setTimeout(()=>el.classList.remove('saved-pulse'), 600);
  }

  const agencyNames = () => (state.agencies || []).map(a => a.agency).filter(Boolean);
  const inspectorContacts = () => { state.inspectors = Array.isArray(state.inspectors) ? state.inspectors : []; return state.inspectors; };

  function fillSelect(id, items, first=''){
    const el = $('#'+id); if(!el) return;
    el.innerHTML = (first ? `<option value="">${esc(first)}</option>` : '') + items.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');
  }

  function renderFilters(){
    fillSelect('agencyFilter', agencyNames(), 'All agencies');
    fillSelect('formAgency', agencyNames());
    fillSelect('inspectorAgency', agencyNames());
    fillSelect('inspectorAgencyFilter', agencyNames(), 'All agencies');
    fillSelect('agencyLogFilter', agencyNames(), 'All agency logs');
    fillSelect('statusFilter', state.lookups.statuses || [], 'All statuses');
    fillSelect('formStatus', state.lookups.statuses || []);
    const typeList=$('#typesList'); if(typeList) typeList.innerHTML=(state.lookups.inspectionTypes || []).map(t=>`<option value="${esc(t)}"></option>`).join('');
    const inspList=$('#inspectorsList'); if(inspList) inspList.innerHTML=inspectorContacts().map(i=>`<option value="${esc(i.name)}" label="${esc(i.agency)} ${esc(i.phone || '')}"></option>`).join('');
  }

  function filteredInspections(){
    const q=($('#searchInput')?.value || '').toLowerCase();
    const ag=$('#agencyFilter')?.value || '';
    const st=$('#statusFilter')?.value || '';
    const dt=$('#dateFilter')?.value || '';
    return (state.inspections || []).filter(r =>
      (!ag || r.agency===ag) && (!st || (r.status || '')===st) && (!dt || r.scheduledDate===dt) &&
      (!q || [r.agency,r.permit,r.jobName,r.requestDate,r.inspectionType,r.scheduledDate,r.time,r.inspector,r.status].join(' ').toLowerCase().includes(q))
    );
  }

  function renderDashboard(){
    const data=state.inspections || [], wk=startOfWeek(), end=addDays(wk,6);
    const set=(id,val)=>{ const el=$('#'+id); if(el) el.textContent=val; };
    set('kpiTotal', data.length);
    set('kpiWeek', data.filter(r=>r.scheduledDate>=wk && r.scheduledDate<=end).length);
    set('kpiPassed', data.filter(r=>r.status==='Passed').length);
    set('kpiOpen', data.filter(r=>isOpen(r.status)).length);
    const wrap=$('#agencySummary'); if(!wrap) return;
    wrap.innerHTML=(state.agencies || []).map(a=>{
      const items=data.filter(r=>r.agency===a.agency);
      const passed=items.filter(r=>r.status==='Passed').length, failed=items.filter(r=>r.status==='Failed').length, open=items.filter(r=>isOpen(r.status)).length;
      return `<div class="agency-summary-row"><b>${esc(a.agency)}</b><span>Total: ${items.length}</span><span>Passed: ${passed}</span><span>Failed: ${failed}</span><span>Open: ${open}</span><span>${items.length?Math.round(passed/items.length*100):0}%</span></div>`;
    }).join('');
  }

  function renderTable(){
    const body = $('#inspectionTable tbody'); if(!body) return;
    const rows = filteredInspections();
    body.innerHTML = rows.map(r=>`<tr><td>${esc(r.agency)}</td><td>${esc(r.permit)}</td><td><b>${esc(r.jobName)}</b></td><td>${esc(r.requestDate)}</td><td>${esc(r.inspectionType)}</td><td>${esc(r.scheduledDate)}</td><td>${esc(r.time)}</td><td>${esc(r.inspector)}</td><td><span class="status ${statusClass(r.status)}">${esc(r.status || 'Open')}</span></td><td><button class="secondary edit-inspection" data-id="${esc(r.id)}">Edit</button></td></tr>`).join('') || '<tr><td colspan="10" class="empty-cell">No inspections found.</td></tr>';
    $$('.edit-inspection', body).forEach(btn=>btn.addEventListener('click',()=>openModal(state.inspections.find(r=>r.id===btn.dataset.id))));
  }

  function weekStats(start){
    const end=addDays(start,6);
    const rows=(state.agencies || []).map(a=>{
      const items=(state.inspections || []).filter(r=>r.agency===a.agency && r.scheduledDate>=start && r.scheduledDate<=end);
      const passed=items.filter(r=>r.status==='Passed').length;
      const failed=items.filter(r=>r.status==='Failed').length;
      const completed=items.filter(r=>['Passed','Failed','Completed'].includes(r.status)).length;
      const waiting=items.filter(r=>r.status==='Waiting/Delayed').length;
      const rescheduled=items.filter(r=>r.status==='Rescheduled').length;
      const open=items.filter(r=>!r.status || isOpen(r.status)).length;
      const passRate=(passed+failed)>0 ? Math.round(passed/(passed+failed)*100) : 0;
      return {agency:a.agency, scheduled:items.length, passed, failed, completed, waiting, rescheduled, open, passRate};
    });
    const total=rows.reduce((t,r)=>({agency:'TOTAL', scheduled:t.scheduled+r.scheduled, passed:t.passed+r.passed, failed:t.failed+r.failed, completed:t.completed+r.completed, waiting:t.waiting+r.waiting, rescheduled:t.rescheduled+r.rescheduled, open:t.open+r.open, passRate:0}), {agency:'TOTAL',scheduled:0,passed:0,failed:0,completed:0,waiting:0,rescheduled:0,open:0,passRate:0});
    total.passRate=(total.passed+total.failed)>0 ? Math.round(total.passed/(total.passed+total.failed)*100) : 0;
    return {start,end,rows,total};
  }
  function summaryTable(title, stats, tone){
    const cols=['Agency','Scheduled','Passed','Failed','Completed','Waiting/Delayed','Rescheduled','Open/Blank','Pass Rate'];
    const rowHtml=r=>`<tr class="${r.agency==='TOTAL'?'total-row':''}"><td>${esc(r.agency)}</td><td>${r.scheduled}</td><td>${r.passed}</td><td>${r.failed}</td><td>${r.completed}</td><td>${r.waiting}</td><td>${r.rescheduled}</td><td>${r.open}</td><td>${r.passRate}%</td></tr>`;
    return `<div class="weekly-section ${tone}"><div class="weekly-section-title">${esc(title)}</div><table class="weekly-summary-table"><thead><tr>${cols.map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>${stats.rows.map(rowHtml).join('')}${rowHtml(stats.total)}</tbody></table></div>`;
  }
  function renderWeekly(){
    const input=$('#weekStart'); if(!input) return;
    const currentStart = input.value || startOfWeek();
    const current = weekStats(currentStart), prior = weekStats(addDays(currentStart,-7));
    const range=$('#weekRange'); if(range) range.textContent=`Prior Week: ${fmtDate(prior.start)} - ${fmtDate(prior.end)}   Current Week: ${fmtDate(current.start)} - ${fmtDate(current.end)}`;
    const wrap=$('#weeklyReport'); if(!wrap) return;
    wrap.innerHTML=`<div class="weekly-sheet"><div class="weekly-company-head"><div><img class="weekly-logo" src="assets/reliant-logo.png" alt="Reliant logo"><div class="weekly-logo-sub">CONSTRUCTION LLC</div></div><div class="weekly-company-info">2919 GALENA DR. HENDERSON, NV 89074<br>LICENSE NUMBER 0064190<br>(702) 595-5525 OFFICE, (702) 565-0291<br>BID LIMIT : UNLIMITED</div></div><div class="weekly-title-bar">INSPECTIONS WEEKLY SUMMARY</div><div class="weekly-range-bar">Prior Week: ${fmtDate(prior.start)} - ${fmtDate(prior.end)} &nbsp;&nbsp;&nbsp; Current Week: ${fmtDate(current.start)} - ${fmtDate(current.end)}</div><table class="week-date-table"><tbody><tr><th>Week</th><td>${fmtDate(prior.start)}</td><td>${fmtDate(prior.end)}</td></tr><tr><th>Current Week</th><td>${fmtDate(current.start)}</td><td>${fmtDate(current.end)}</td></tr></tbody></table>${summaryTable('PRIOR WEEK SUMMARY', prior, 'prior')}${summaryTable('CURRENT WEEK SUMMARY', current, 'current')}</div>`;
  }

  function renderAgencies(){
    const wrap=$('#agencyCards'); if(!wrap) return;
    const selected=$('#agencyLogFilter')?.value || '';
    const list=(state.agencies || []).filter(a=>!selected || a.agency===selected);
    wrap.innerHTML=list.map(a=>{
      const rows=(state.inspections || []).filter(r=>r.agency===a.agency).sort((x,y)=>(x.scheduledDate||'').localeCompare(y.scheduledDate||'') || (x.time||'').localeCompare(y.time||''));
      const blanks=Array.from({length: Math.max(3, 22-rows.length)},()=>'<tr class="blank-row"><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>').join('');
      return `<div class="agency-card log-sheet"><div class="sheet-title">Project Inspections</div><div class="agency-meta"><b>Agency:</b><span>${esc(a.agency)}</span><b>Inspection #:</b><span>${esc(a.phone||'')}</span>${a.portal?`<b>Portal Link:</b><span><a href="${esc(a.portal)}" target="_blank">${esc(a.portal)}</a></span>`:''}${Array.isArray(a.notes)&&a.notes.length?`<b>Notes:</b><span>${a.notes.map(esc).join(' / ')}</span>`:''}</div><p class="sheet-note">Columns match your field book: Permit # / Request Date / Project Name / Inspection Type / Date Scheduled / Date Time / Status.</p><table class="report-table agency-log-table"><thead><tr><th>Permit #</th><th>Request Date</th><th>Project Name</th><th>Inspection Type</th><th>Date Scheduled</th><th>Date Time</th><th>Inspector</th><th>Status</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.permit)}</td><td>${esc(r.requestDate)}</td><td>${esc(r.jobName)}</td><td>${esc(r.inspectionType)}</td><td>${esc(r.scheduledDate)}</td><td>${esc(r.time)}</td><td>${esc(r.inspector)}</td><td>${esc(r.status)}</td></tr>`).join('')}${blanks}</tbody></table></div>`;
    }).join('') || '<div class="panel">No agencies found.</div>';
  }

  function filteredInspectors(){
    const q=($('#inspectorSearch')?.value || '').toLowerCase();
    const ag=$('#inspectorAgencyFilter')?.value || '';
    return inspectorContacts().filter(i=>(!ag || i.agency===ag) && (!q || [i.agency,i.name,i.phone].join(' ').toLowerCase().includes(q)));
  }
  function renderInspectors(){
    const body=$('#inspectorTable tbody'); if(!body) return;
    const rows=filteredInspectors();
    body.innerHTML=rows.map(i=>`<tr><td>${esc(i.agency)}</td><td><b>${esc(i.name)}</b></td><td>${esc(i.phone||'')}</td><td><button class="secondary edit-inspector" data-id="${esc(i.id)}">Edit</button></td></tr>`).join('') || '<tr><td colspan="4" class="empty-cell">No inspector contacts yet. Click + Add Inspector.</td></tr>';
    $$('.edit-inspector', body).forEach(btn=>btn.addEventListener('click',()=>openInspectorModal(state.inspectors.find(i=>i.id===btn.dataset.id))));
  }

  function renderSettings(){
    const dark=$('#darkToggle'); if(dark) dark.checked=document.body.classList.contains('dark');
    const t=$('#typeList'); if(t) t.value=(state.lookups.inspectionTypes || []).join('\n');
    const s=$('#statusList'); if(s) s.value=(state.lookups.statuses || []).join('\n');
  }

  function renderCalendar(){
    const title=$('#calendarTitle'), grid=$('#calendarGrid'); if(!title || !grid) return;
    const y=calDate.getFullYear(), m=calDate.getMonth();
    title.textContent=calDate.toLocaleString(undefined,{month:'long',year:'numeric'});
    const first=new Date(y,m,1), start=new Date(first); start.setDate(1-((first.getDay()+6)%7));
    const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
    let html=days.map(d=>`<div class="cal-head">${d}</div>`).join('');
    for(let i=0;i<42;i++){
      const d=new Date(start); d.setDate(start.getDate()+i); const iso=ymd(d);
      const items=(state.inspections || []).filter(r=>r.scheduledDate===iso);
      html += `<div class="cal-day ${d.getMonth()!==m?'muted':''}"><div class="cal-date">${d.getDate()}</div>${items.map(r=>`<div class="cal-item" data-id="${esc(r.id)}"><b>${esc(r.time||'')}</b> ${esc(r.jobName)}<br>${esc(r.agency)} / ${esc(r.inspectionType)}</div>`).join('')}</div>`;
    }
    grid.innerHTML=html;
    $$('.cal-item', grid).forEach(el=>el.addEventListener('click',()=>openModal(state.inspections.find(r=>r.id===el.dataset.id))));
  }

  function renderAll(){
    renderFilters(); renderDashboard(); renderTable(); renderWeekly(); renderAgencies(); renderInspectors(); renderSettings(); renderCalendar(); saveState(false);
  }

  function switchView(view){
    if(!view) return;
    $$('.nav').forEach(x=>x.classList.toggle('active', x.dataset.view===view));
    $$('.view').forEach(x=>x.classList.toggle('active', x.id===view));
    const nav=$(`.nav[data-view="${view}"]`);
    const title=$('#pageTitle'); if(title && nav) title.textContent=nav.textContent.trim();
    const subtitles={dashboard:'Quick look at inspection activity.',inspections:'Search, add, and update inspection records.',calendar:'All inspections listed by scheduled date.',weekly:'Weekly report layout matching your inspection summary sheet.',agencies:'Preset agency contacts, portals, and full printable agency log sheets.',inspectors:'Inspector contact list by agency. Autosaves locally.',settings:'Inspection type/status lists and app preferences.'};
    const sub=$('#pageSubtitle'); if(sub) sub.textContent=subtitles[view] || '';
  }

  function openModal(r={}){
    r = r || {};
    const set=(id,val)=>{ const el=$('#'+id); if(el) el.value=val ?? ''; };
    const mt=$('#modalTitle'); if(mt) mt.textContent=r.id?'Edit Inspection':'Add Inspection';
    set('editId', r.id || ''); set('formAgency', r.agency || agencyNames()[0] || ''); set('formPermit', r.permit || ''); set('formJob', r.jobName || ''); set('formRequest', r.requestDate || todayISO()); set('formType', r.inspectionType || ''); set('formScheduled', r.scheduledDate || todayISO()); set('formTime', r.time || ''); set('formInspector', r.inspector || ''); set('formStatus', r.status || 'Open');
    const del=$('#deleteInspection'); if(del) del.style.visibility=r.id?'visible':'hidden';
    const overlay=$('#modalOverlay'); if(overlay) overlay.hidden=false;
    setTimeout(()=>$('#formJob')?.focus(), 30);
  }
  function closeModal(){ const overlay=$('#modalOverlay'); if(overlay) overlay.hidden=true; }

  function openInspectorModal(i={}){
    i = i || {};
    const set=(id,val)=>{ const el=$('#'+id); if(el) el.value=val ?? ''; };
    const mt=$('#inspectorModalTitle'); if(mt) mt.textContent=i.id?'Edit Inspector':'Add Inspector';
    set('editInspectorId', i.id || ''); set('inspectorAgency', i.agency || agencyNames()[0] || ''); set('inspectorName', i.name || ''); set('inspectorPhone', i.phone || '');
    const del=$('#deleteInspector'); if(del) del.style.visibility=i.id?'visible':'hidden';
    const overlay=$('#inspectorModalOverlay'); if(overlay) overlay.hidden=false;
    setTimeout(()=>$('#inspectorName')?.focus(), 30);
  }
  function closeInspectorModal(){ const overlay=$('#inspectorModalOverlay'); if(overlay) overlay.hidden=true; }

  function bindEvents(){
    $$('.nav').forEach(btn=>btn.addEventListener('click',()=>switchView(btn.dataset.view)));
    ['searchInput','agencyFilter','statusFilter','dateFilter'].forEach(id=>on('#'+id,'input',renderTable));
    on('#weekStart','input',renderWeekly);
    on('#printReport','click',()=>{ switchView('weekly'); setTimeout(()=>window.print(),100); });
    on('#printAgencyLogs','click',()=>{ switchView('agencies'); setTimeout(()=>window.print(),100); });
    on('#agencyLogFilter','input',renderAgencies);
    on('#inspectorSearch','input',renderInspectors);
    on('#inspectorAgencyFilter','input',renderInspectors);
    on('#prevMonth','click',()=>{ calDate.setMonth(calDate.getMonth()-1); renderCalendar(); });
    on('#nextMonth','click',()=>{ calDate.setMonth(calDate.getMonth()+1); renderCalendar(); });
    on('#addBtn','click',()=>openModal());
    on('#closeModal','click',closeModal); on('#cancelModal','click',closeModal);
    on('#modalOverlay','click',e=>{ if(e.target && e.target.id==='modalOverlay') closeModal(); });
    on('#addInspectorBtn','click',()=>openInspectorModal());
    on('#closeInspectorModal','click',closeInspectorModal); on('#cancelInspectorModal','click',closeInspectorModal);
    on('#inspectorModalOverlay','click',e=>{ if(e.target && e.target.id==='inspectorModalOverlay') closeInspectorModal(); });

    on('#inspectionForm','submit',e=>{
      e.preventDefault();
      const id=$('#editId')?.value || uid('insp');
      const r={ id, agency:$('#formAgency')?.value || '', permit:($('#formPermit')?.value || '').trim(), jobName:($('#formJob')?.value || '').trim(), requestDate:$('#formRequest')?.value || '', inspectionType:($('#formType')?.value || '').trim(), scheduledDate:$('#formScheduled')?.value || '', time:($('#formTime')?.value || '').trim(), inspector:($('#formInspector')?.value || '').trim(), status:$('#formStatus')?.value || 'Open' };
      if(r.inspectionType && !state.lookups.inspectionTypes.includes(r.inspectionType)) state.lookups.inspectionTypes.push(r.inspectionType);
      const idx=(state.inspections || []).findIndex(x=>x.id===id);
      if(idx>=0) state.inspections[idx]=r; else state.inspections.unshift(r);
      if(r.inspector && !inspectorContacts().some(i=>i.agency===r.agency && i.name.toLowerCase()===r.inspector.toLowerCase())) state.inspectors.push({id:uid('inspc'), agency:r.agency, name:r.inspector, phone:''});
      closeModal(); renderAll(); autosave(); switchView('inspections');
    });

    on('#deleteInspection','click',()=>{ const id=$('#editId')?.value; if(id && confirm('Delete this inspection?')){ state.inspections=state.inspections.filter(r=>r.id!==id); closeModal(); renderAll(); autosave(); } });
    on('#exportBtn','click',()=>{ const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='reliant-inspection-backup.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),1000); });
    on('#importFile','change',e=>{ const file=e.target.files[0]; if(!file) return; const reader=new FileReader(); reader.onload=()=>{ try{ state=normalize(JSON.parse(reader.result)); renderAll(); autosave(); }catch(err){ alert('That backup file could not be loaded.'); } }; reader.readAsText(file); });
    on('#saveSettings','click',()=>{ state.lookups.inspectionTypes=($('#typeList')?.value || '').split('\n').map(x=>x.trim()).filter(Boolean); state.lookups.statuses=($('#statusList')?.value || '').split('\n').map(x=>x.trim()).filter(Boolean); renderAll(); autosave(); const sub=$('#pageSubtitle'); if(sub) sub.textContent='Settings saved.'; });
    on('#darkToggle','change',e=>{ document.body.classList.toggle('dark', e.target.checked); localStorage.setItem('inspection.dark', e.target.checked?'1':'0'); autosave(); });
    on('#resetData','click',()=>{ if(confirm('Reset all local app data back to the uploaded workbook seed?')){ localStorage.removeItem(KEY); state=normalize(null); renderAll(); autosave(); } });

    on('#inspectorForm','submit',e=>{
      e.preventDefault();
      const id=$('#editInspectorId')?.value || uid('inspc');
      const contact={ id, agency:$('#inspectorAgency')?.value || '', name:($('#inspectorName')?.value || '').trim(), phone:($('#inspectorPhone')?.value || '').trim() };
      if(!contact.name) return;
      const idx=inspectorContacts().findIndex(x=>x.id===id);
      if(idx>=0) state.inspectors[idx]=contact; else state.inspectors.push(contact);
      closeInspectorModal(); renderAll(); autosave(); switchView('inspectors');
    });
    on('#deleteInspector','click',()=>{ const id=$('#editInspectorId')?.value; if(id && confirm('Delete this inspector contact?')){ state.inspectors=inspectorContacts().filter(i=>i.id!==id); closeInspectorModal(); renderAll(); autosave(); } });
    ['typeList','statusList'].forEach(id=>on('#'+id,'input',()=>{ const el=$('#saveIndicator'); if(el) el.textContent='Editing...'; }));
  }

  function init(){
    try{
      if(localStorage.getItem('inspection.dark')==='1') document.body.classList.add('dark');
      state = loadState();
      const week=$('#weekStart'); if(week && !week.value) week.value=startOfWeek();
      bindEvents();
      renderAll();
      showSaved();
    }catch(e){
      console.error('App failed to initialize', e);
      alert('The app hit a startup error. Please send this version back for repair.');
    }
  }

  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
