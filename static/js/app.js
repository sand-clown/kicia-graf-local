function getStatusLabel(status) {
  if (typeof window.t === "function" && status) {
    const translated = window.t("status." + status);
    if (translated !== "status." + status) return translated;
  }
  return status || "Nieokreślony";
}

const S = { modules: [], connections: [], projects: [], pid: null, selected: null, pending: null, font: (() => {
    try { return parseInt(localStorage.getItem('kiciagraf_font') || '100') || 100; }
    catch (_) { return 100; }
  })(), zoom: 1, descEntries: [], notesEntries: [] };
function applyFont() { var zoom = parseInt(S.font) || 100; document.body.style.zoom = zoom + "%"; try { localStorage.setItem("kiciagraf_font", zoom); } catch (_) {} document.getElementById("font-size").value=zoom; }
const api = {
  get: async (u) => (await fetch(u, {headers: authHeaders()})).json(),
  post: async (u, d) => (await fetch(u, {method:'POST',headers:authHeaders(),body:JSON.stringify(d)})).json(),
  put: async (u, d) => { await fetch(u, {method:'PUT',headers:authHeaders(),body:JSON.stringify(d)}); },
  del: async (u) => { await fetch(u, {method:'DELETE',headers:authHeaders()}); }
};

function renderProjects() { const l=document.getElementById('projects-list'); l.textContent=''; S.projects.forEach(p=>{ const d=document.createElement('div'); d.className='project-item'+(p.id===S.pid?' active':''); d.style.display='flex'; d.style.alignItems='center'; d.style.gap='6px';
    d.innerHTML = '<span style="flex:1;font-size:15px" onclick="selectProject('+p.id+')">📄 '+p.name+'</span>';
    d.ondblclick = function() { renameProject(p.id); };
    d.title = 'Podwójny klik = zmiana nazwy';
    l.appendChild(d); }); }

var fbFiles = [];
var fbFolder = '';
var saveQueue = Promise.resolve();
async function loadFBFiles(folder) {
  if (folder !== undefined) fbFolder = folder || '';
  var fbToken = localStorage.getItem("fb_token");
  if (!fbToken) return;
  try {
    var url = "/api/fb/files";
    if (fbFolder) url += "?folder=" + encodeURIComponent(fbFolder);
    var r = await fetch(url, {headers: {"X-Auth": fbToken, "X-FB-Token": fbToken}});
    if (!r.ok) return;
    var data = await r.json();
    fbFiles = data;
    renderFBFiles();
  var header = document.getElementById('folder-path-header');
  if (header) {
    header.textContent = fbFolder ? '📁 /' + fbFolder.replace(/^\//, '') : '📁 Główny';
  }
  } catch(e) { console.error("FB load:", e); }
}
function renderFBFiles() {
  var el = document.getElementById("fb-files-list");
  if (!el) return;
  el.innerHTML = (fbFolder ? '<div onclick="loadFBFiles(\'\')" style="cursor:pointer;padding:4px 8px;font-size:18px;color:var(--text2)">📁 ..</div>' : '') + fbFiles.map(function(f) {
    if (f.isDir) {
      return '<div onclick="loadFBFiles(\''+f.path+'\')" style="cursor:pointer;padding:8px 12px;border-radius:8px;font-size:18px;transition:all 0.15s;margin:2px 0" onmouseover="this.style.background=\'#e8e6dc\'" onmouseout="this.style.background=\'transparent\'">📁 '+f.name+'</div>';
    }
    return '<div onclick="importFromFBFile(\''+f.path+'\')" style="cursor:pointer;padding:8px 12px;border-radius:8px;font-size:18px;transition:all 0.15s;margin:2px 0" onmouseover="this.style.background=\'#e8e6dc\';this.style.paddingLeft=\'16px\'" onmouseout="this.style.background=\'transparent\';this.style.paddingLeft=\'12px\'">📦 '+f.name+'</div>';
  }).join("") || "<div style=\"font-size:18px;color:gray\">Pusto</div>";
}
async function importFromFBFile(path) {
  var fbToken = localStorage.getItem("fb_token");
  if (!fbToken) return;
  try {
    var r = await fetch("/api/import-from-fb", {
      method: "POST",
      headers: {"Content-Type": "application/json", "Authorization": "Bearer "+AUTH_TOKEN, "X-FB-Token": fbToken},
      body: JSON.stringify({path: path})
    });
    var data = await r.json();
    if (data.ok) { await loadProjects(); await selectProject(data.project_id); alert("Zaimportowano i załadowano!"); }
    else alert("Błąd: " + (data.detail || ""));
  } catch(e) { console.error(e); }
}
async function loadProjects() {
  if (!AUTH_TOKEN) return;
  const url = currentFolderId != null ? "/api/projects?folder_id="+currentFolderId : "/api/projects";
  const res = await fetch(url, {headers: authHeaders()});
  if (!res.ok) { console.error("loadProjects:", res.status); return; }
  S.projects = await res.json();
  // Nie twórz automatycznie projektu
  S.pid = null;
  renderProjects();
  updateFolderPath();
}

async function selectProject(id){
  // if (S.pid && S.pid !== id) { await saveToFB(); }
  S.pid=id; S.selected=null; S.pending=null; closeDoc(); await loadAll(); renderProjects(); }
async function newProject(){
  const btn = event?.target;
  if (btn) { btn.disabled = true; setTimeout(() => { btn.disabled = false; }, 1000); }
  var n=prompt('Nazwa:');
  if(n){
    var r=await api.post('/api/projects',{name:n, fb_folder: fbFolder || ''});
    await loadProjects();
    S.pid=r.id;
    loadFBFiles();
    if (document.getElementById("doc-view") && document.getElementById("doc-view").classList.contains("active")) openDoc();
    loadAll();
    renderProjects();
    updateSidebar();
    saveToFB();
    loadFBFiles();
    if (document.getElementById("doc-view") && document.getElementById("doc-view").classList.contains("active")) openDoc();
  }
}
async function renameProject(id) {
  var p = S.projects.find(function(x){return x.id===id});
  if (!p) return;
  var name = prompt('Nowa nazwa projektu:', p.name);
  if (!name) return;
  await api.put('/api/projects/'+id, {name:name, description:p.description||''});
  loadProjects();
  renderProjects();
}

async function deleteProject(){
  if (!S.pid) return;
  var p = S.projects.find(function(x){return x.id===S.pid});
  if (!confirm('Usunąć: ' + (p ? p.name : 'projekt') + '?')) return;
  // Przed usunięciem: utwórz folder del i skopiuj ZIP
  var fbToken = localStorage.getItem("fb_token");
  // Kosz obsługiwany przez backend (main.py) – zmienia .zip na .del
  // Wyczyść bazę (backend usunie też ZIP)
  await api.del('/api/projects/'+S.pid);
  S.selected = null;
  S.modules = [];
  S.connections = [];
  S.pid = null;
  S.currentProjectName = null;
  renderCanvas();
  await loadProjects();
  loadFBFiles();
    if (document.getElementById("doc-view") && document.getElementById("doc-view").classList.contains("active")) openDoc();
  renderProjects();
  renderFBFiles();
}
async function loadAll(){ if(!S.pid)return; [S.modules,S.connections]=await Promise.all([api.get('/api/projects/'+S.pid+'/modules'),api.get('/api/projects/'+S.pid+'/connections')]); renderCanvas(); }
function edgePoint(a,b){ const ax=a.x+(a.w||180)/2, ay=a.y+(a.h||100)/2, bx=b.x+(b.w||180)/2, by=b.y+(b.h||100)/2, dx=bx-ax, dy=by-ay, hw=(a.w||180)/2, hh=(a.h||100)/2; if(Math.abs(dx)*hh>Math.abs(dy)*hw)return[ax+Math.sign(dx)*hw, ay+dy*(hw/Math.max(Math.abs(dx),0.01))]; return[ax+dx*(hh/Math.max(Math.abs(dy),0.01)), ay+Math.sign(dy)*hh]; }

var moduleSearchQuery = '';

function normalizeSearchText(value) {
  return String(value || '')
    .toLocaleLowerCase('pl')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function moduleMatchesSearch(module) {
  if (!moduleSearchQuery) return true;
  const text = normalizeSearchText(
    (module.title || '') + '\n' + (module.description || '')
  );
  return text.includes(moduleSearchQuery);
}

function applyFilter() {
  const input = document.getElementById('filter-input');
  moduleSearchQuery = normalizeSearchText(input ? input.value.trim() : '');
  renderCanvas();
}


function buildModuleContentIndicators() {
  const modules = S.project && Array.isArray(S.project.modules)
    ? S.project.modules
    : (Array.isArray(S.modules) ? S.modules : []);
  const attachments = S.project && Array.isArray(S.project.attachments)
    ? S.project.attachments
    : [];

  const childrenByParent = new Map();
  const attachmentsByModule = new Set();

  modules.forEach(module => {
    const key = String(module.parent_id ?? "");
    if (!childrenByParent.has(key)) childrenByParent.set(key, []);
    childrenByParent.get(key).push(module);
  });

  attachments.forEach(file => {
    attachmentsByModule.add(String(file.module_id));
  });

  const result = new Map();

  modules.forEach(root => {
    const materials = [];
    const visited = new Set();
    const stack = [root];

    while (stack.length) {
      const module = stack.pop();
      const id = String(module.id);
      if (visited.has(id)) continue;
      visited.add(id);

      const title = (module.title || "Bez nazwy").split("\n")[0];

      if (String(module.description || "").trim()) {
        materials.push({
          icon: "📘", label: title, moduleId: module.id, kind: "Opis"
        });
      }
      if (String(module.notes || "").trim()) {
        materials.push({
          icon: "📝", label: title, moduleId: module.id, kind: "Dziennik zmian"
        });
      }
      if (attachmentsByModule.has(id)) {
        materials.push({
          icon: "📎", label: title, moduleId: module.id, kind: "Załączniki"
        });
      }

      const children = childrenByParent.get(id) || [];
      for (let i = children.length - 1; i >= 0; i--) {
        stack.push(children[i]);
      }
    }

    result.set(String(root.id), materials);
  });

  return result;
}

function renderCanvas(){
  const cv=document.getElementById('canvas'); while(cv.firstChild)cv.removeChild(cv.firstChild);
  cv.style.width='3000px'; cv.style.height='3000px'; cv.style.transform=`scale(${S.zoom})`; cv.style.transformOrigin='0 0';
  const contentIndicators = buildModuleContentIndicators();
  const sorted = [...S.modules].sort((a,b) => (b.w||180)*(b.h||100) - (a.w||180)*(a.h||100));
  sorted.forEach((m, index) => {
    if (!moduleMatchesSearch(m)) return;
    const d=document.createElement('div'); d.className='module '+((m.parent_color)||(m.status)||'red'); d.setAttribute('data-id', m.id);
    if(S.selected===m.id)d.classList.add('selected'); if(S.pending===m.id)d.style.outline='3px solid #64B5F6';
    d.style.left=m.x+'px'; d.style.top=m.y+'px'; d.style.width=(m.w||180)+'px'; d.style.minHeight=(m.h||100)+'px'; d.style.fontSize='16px';
    d.style.zIndex = 10 + index;
    
    // Tytuł: pierwsza linia = tytuł (bold, pełna czcionka), reszta = opis (mniejsza)
    const rawTitle = m.title||'';
    const lines = rawTitle.split('\n');
    const firstLine = lines[0] || '';
    const restLines = lines.slice(1).join('\n');
    
    var displayStatus = m.parent_color || m.status;
    var statusText = getStatusLabel(displayStatus);
    
    const t=document.createElement('div'); t.className='m-title'; 
    if (labelMode) {
      const statusLabel = document.createElement('span');
      statusLabel.style.cssText = 'display:inline-block;font-size:13px;opacity:0.8;margin-right:6px;';
      statusLabel.textContent = statusText;
      t.appendChild(statusLabel);
    }

    const moduleMaterials = contentIndicators.get(String(m.id)) || [];

    const statusColors = {
      red:'#e74c3c', yellow:'#f1c40f', blue:'#3498db',
      green:'#2ecc71', gray:'#888888', brown:'#8b5a2b',
      purple:'#9b59b6', white:'#eeeeee', orange:'#e67e22'
    };

    const statusDot = document.createElement('span');
    statusDot.style.cssText = 'display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:7px;border:1px solid rgba(0,0,0,0.35);vertical-align:middle;';
    statusDot.style.backgroundColor = statusColors[displayStatus] || '#cccccc';
    if (moduleMaterials.length) {
      statusDot.classList.add('content-glow');
      statusDot.style.cursor = 'pointer';
      statusDot.title = 'Otwórz dokumentację modułu lub jego elementów podrzędnych';
      statusDot.addEventListener('mousedown', event => event.stopPropagation());
      statusDot.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        openKanbanDocumentation(moduleMaterials[0].moduleId);
      });
    }
    t.appendChild(statusDot);

    const titleText = document.createElement('span');
    titleText.style.cssText = 'font-size:16px;font-weight:500;';
    titleText.textContent = firstLine;
    t.appendChild(titleText);
    d.appendChild(t);
    
    if (restLines) {
      const desc=document.createElement('div'); desc.className='m-desc';
      desc.textContent = restLines;
      desc.style.fontSize = '0.8em';
      d.appendChild(desc);
    }
    ['top','bottom','left','right'].forEach(pos=>{ const dot=document.createElement('div'); dot.className='dot '+pos; dot.addEventListener('click',function(e){e.stopPropagation();e.preventDefault();startConnection(m.id);}); d.appendChild(dot); });
    const h=document.createElement('div'); h.className='resize-handle'; d.appendChild(h);
    let dragTimer = null;
    let mouseDown = false;
    let dragStarted = false;
    
    d.addEventListener('mousedown', function(e){
      if(e.button !== 0) return;
      if(e.target.classList.contains('dot')) return;
      if(e.target.classList.contains('resize-handle')){startResize(e,m);return;}
      
      mouseDown = true;
      dragStarted = false;
      
      dragTimer = setTimeout(function(){
        if(!mouseDown) return;
        dragStarted = true;
        selectModule(m.id);
        startDrag(e,m);
      }, 300);
    });
    
    d.addEventListener('mouseup', function(){
      mouseDown = false;
      if(dragTimer){clearTimeout(dragTimer);dragTimer=null;}
      if(!dragStarted){selectModule(m.id);}
    });
    
    d.addEventListener('mouseleave', function(){
      mouseDown = false;
      if(dragTimer){clearTimeout(dragTimer);dragTimer=null;}
    });
    
    d.addEventListener('dblclick', function(e){ console.log('DBLCLICK!', m.id);
      if(e.target.classList.contains('dot')) return;
      if(e.target.classList.contains('resize-handle')) return;
      e.preventDefault();
      selectModule(m.id);
      if(typeof enterModule==='function'){enterModule(m.id);} else { console.log('enterModule not found'); }
    });
    cv.appendChild(d);
  });
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.style.cssText='width:100%;height:100%;position:absolute;top:0;left:0;z-index:5;pointer-events:none;';
  S.connections.forEach(c=>{
    const f=S.modules.find(m=>m.id===c.from_module), t=S.modules.find(m=>m.id===c.to_module);
    if(!f||!t)return;
    if (!moduleMatchesSearch(f) || !moduleMatchesSearch(t)) return;
    const [fx,fy]=edgePoint(f,t),[tx,ty]=edgePoint(t,f);
    const mx=(fx+tx)/2, my=(fy+ty)/2, angle=Math.atan2(ty-fy,tx-fx), dir=c.direction||'BOTH';
    const line=document.createElementNS('http://www.w3.org/2000/svg','line');
    line.setAttribute('x1',fx); line.setAttribute('y1',fy); line.setAttribute('x2',tx); line.setAttribute('y2',ty);
    line.setAttribute('stroke','#555'); line.setAttribute('stroke-width','3'); line.setAttribute('stroke-linecap','round');
    svg.appendChild(line);
    const g=document.createElementNS('http://www.w3.org/2000/svg','g');
    g.setAttribute('transform','translate('+mx+','+my+') rotate('+(angle*180/Math.PI)+')');
    g.style.cssText='cursor:pointer;pointer-events:auto;';
    const hit=document.createElementNS('http://www.w3.org/2000/svg','circle');
    hit.setAttribute('cx','0'); hit.setAttribute('cy','0'); hit.setAttribute('r','28'); hit.setAttribute('fill','transparent');
    g.appendChild(hit);
    const as=16, gap=4;
    if(dir==='BOTH'){
      const g1=document.createElementNS('http://www.w3.org/2000/svg','g'); g1.setAttribute('transform','translate('+(-gap-as/2)+',0) scale(-1,1)');
      const p1=document.createElementNS('http://www.w3.org/2000/svg','polygon'); p1.setAttribute('points',as+',0 -'+(as*0.4)+',-'+(as*0.45)+' -'+(as*0.4)+','+(as*0.45)); p1.setAttribute('fill','#555'); g1.appendChild(p1); g.appendChild(g1);
      const g2=document.createElementNS('http://www.w3.org/2000/svg','g'); g2.setAttribute('transform','translate('+(gap+as/2)+',0)');
      const p2=document.createElementNS('http://www.w3.org/2000/svg','polygon'); p2.setAttribute('points',as+',0 -'+(as*0.4)+',-'+(as*0.45)+' -'+(as*0.4)+','+(as*0.45)); p2.setAttribute('fill','#555'); g2.appendChild(p2); g.appendChild(g2);
    } else if(dir==='A_TO_B'){
      const p=document.createElementNS('http://www.w3.org/2000/svg','polygon'); p.setAttribute('points',(as+4)+',0 -'+(as*0.5)+',-'+(as*0.55)+' -'+(as*0.5)+','+(as*0.55)); p.setAttribute('fill','#555'); g.appendChild(p);
    } else {
      const p=document.createElementNS('http://www.w3.org/2000/svg','polygon'); p.setAttribute('points','-'+(as+4)+',0 '+(as*0.5)+',-'+(as*0.55)+' '+(as*0.5)+','+(as*0.55)); p.setAttribute('fill','#555'); g.appendChild(p);
    }
    g.addEventListener('click',function(e){e.stopPropagation();toggleDirection(c.id);});
    g.addEventListener('contextmenu',function(e){e.preventDefault();e.stopPropagation();removeConnection(c.id);});
    svg.appendChild(g);
  });
    // Czarny cień dla wszystkich modułów
  sorted.forEach(m => {
    const el = document.querySelector('.module[data-id="' + m.id + '"]');
    if (el) {
      el.style.boxShadow = m.has_children
        ? "0 0 15px rgba(0,0,0,0.8), 0 0 12px rgba(255,255,255,0.9)"
        : "0 0 15px rgba(0,0,0,0.8)";
      el.style.border = m.has_children
        ? "3px solid white"
        : "1px solid black";
    }
  });
    // Cienie: czarny dla wszystkich, biały dla rodziców (parent_color)
  sorted.forEach(m => {
    const el = document.querySelector('.module[data-id="' + m.id + '"]');
    if (el) {
    }
  });
  cv.appendChild(svg);
  updateSidebar();
    saveToFB();
    loadFBFiles();
    if (document.getElementById("doc-view") && document.getElementById("doc-view").classList.contains("active")) openDoc();
}

function startConnection(modId){if(S.pending===null){S.pending=modId;renderCanvas();document.getElementById('toolbar').style.background='#e8f0ff';}else if(S.pending===modId){S.pending=null;renderCanvas();document.getElementById('toolbar').style.background='';}else{finishConnection(modId);}}
async function finishConnection(targetId){const fromId=S.pending;S.pending=null;document.getElementById('toolbar').style.background='';await api.post('/api/connections',{from:fromId,to:targetId,project_id:S.pid});saveToFB();loadAll();}
async function toggleDirection(id){const c=S.connections.find(x=>x.id===id);if(!c)return;const cyc=['BOTH','A_TO_B','B_TO_A'];const nx=cyc[(cyc.indexOf(c.direction||'BOTH')+1)%3];await api.put('/api/connections/'+id,{direction:nx});saveToFB();loadAll();}
async function removeConnection(id){await api.del('/api/connections/'+id);loadAll();}

function startDrag(e,m){e.preventDefault();const ox=e.clientX-m.x*S.zoom,oy=e.clientY-m.y*S.zoom;function mv(ev){m.x=(ev.clientX-ox)/S.zoom;m.y=(ev.clientY-oy)/S.zoom;renderCanvas();}async function up(){document.removeEventListener('mousemove',mv);document.removeEventListener('mouseup',up);clearTimeout(S.saveTimeout); S.saveTimeout = setTimeout(async () => { await api.put('/api/modules/'+m.id,{x:Math.round(m.x),y:Math.round(m.y),w:m.w,h:m.h,title:m.title,description:m.description,status:m.status});saveToFB(); }, 500);}document.addEventListener('mousemove',mv);document.addEventListener('mouseup',up);}
function startResize(e,m){e.preventDefault();e.stopPropagation();const sx=e.clientX,sy=e.clientY,sw=m.w||180,sh=m.h||100;function mv(ev){m.w=Math.max(140,sw+(ev.clientX-sx)/S.zoom);m.h=Math.max(80,sh+(ev.clientY-sy)/S.zoom);renderCanvas();}async function up(){document.removeEventListener('mousemove',mv);document.removeEventListener('mouseup',up);clearTimeout(S.saveTimeout); S.saveTimeout = setTimeout(async () => { await api.put('/api/modules/'+m.id,{w:Math.round(m.w),h:Math.round(m.h),x:m.x,y:m.y,title:m.title,description:m.description,status:m.status});saveToFB(); }, 500);}document.addEventListener('mousemove',mv);document.addEventListener('mouseup',up);}

function selectModule(id){
    S.selected=id;
    S.descEntries = [];
    S.notesEntries = [];
    document.querySelectorAll('.module').forEach(function(el){el.classList.remove('selected');});
    var el = document.querySelector('.module[data-id="'+id+'"]');
    if(el) el.classList.add('selected');
    updateSidebar();
    saveToFB();
    loadFBFiles();
    if (document.getElementById("doc-view") && document.getElementById("doc-view").classList.contains("active")) openDoc();
    loadDocFiles();
    if (document.getElementById('doc-view').classList.contains('active')) openDoc();
    if(!S.sidebarLocked)document.getElementById('sidebar').classList.remove('collapsed');
    loadProjectTree();
  }
function toggleSidebar(){const sb=document.getElementById('sidebar');sb.classList.toggle('collapsed');S.sidebarLocked=sb.classList.contains('collapsed');localStorage.setItem('kiciagraf_sidebar',S.sidebarLocked?'1':'0');}

function getDisplayedModuleStatus(module){
  const statuses = ['red','yellow','blue','green','gray','brown','purple','white','orange'];
  const element = Array.from(document.querySelectorAll('.module'))
    .find(el => el.dataset.id === String(module.id));
  if (element) {
    const displayed = statuses.find(status => element.classList.contains(status));
    if (displayed) return displayed;
  }
  return module.parent_color || module.status || 'red';
}

function updateSidebar(){
  const m=S.modules.find(x=>x.id===S.selected); const form=document.getElementById('module-form'), ph=document.getElementById('sidebar-placeholder');
  if(!m){form.style.display='none';ph.style.display='block';return;} form.style.display='flex';ph.style.display='none';
  document.getElementById('f-title').value = (m.title||'');
  const displayStatus = getDisplayedModuleStatus(m);
  const oldChildStatus = document.getElementById('child-status-info');
  if (oldChildStatus) oldChildStatus.remove();
  const sr=document.getElementById('f-status');sr.textContent='';
  sr.style.gridTemplateColumns = '1fr 1fr';
  [{s:'red',bg:'#F3C2C2'},{s:'yellow',bg:'#F6E7B8'},{s:'blue',bg:'#C9D9F2'},{s:'green',bg:'#CFE8D6'},{s:'gray',bg:'#D9D7D2'},{s:'brown',bg:'#E5D5C0'},{s:'purple',bg:'#D5C4E0'},{s:'white',bg:'#FAFAFA'},{s:'orange',bg:'#F0A060'}].forEach(st=>{const btn=document.createElement('button');btn.dataset.statusCode=st.s;btn.textContent=getStatusLabel(st.s);btn.style.cssText='padding:14px 10px;border-radius:10px;border:2px solid '+(displayStatus===st.s?'#333':'transparent')+';background:'+st.bg+';cursor:pointer;font-size:16px;font-weight:600;color:#3E3E3A;';if(displayStatus===st.s)btn.classList.add('active');btn.onclick=function(){m.status=st.s;saveModule(m);};sr.appendChild(btn);});

}
async function saveModule(m){await api.put('/api/modules/'+m.id,{title:m.title, description:m.description, x:Math.round(m.x),y:Math.round(m.y),w:Math.round(m.w||180),h:Math.round(m.h||100),status:m.status});saveToFB();loadAll();}
function saveTitle(){
  var m=S.modules.find(function(x){return x.id===S.selected});
  if(m){
    var title = document.getElementById('f-title').value;
    var desc = document.getElementById('f-desc') ? document.getElementById('f-desc').value : '';
    m.title = title + (desc ? '\n' + desc : '');
    m.description = desc;
    saveModule(m);
  }
}
function saveDesc(){
  var m=S.modules.find(function(x){return x.id===S.selected});
  if(m){
    var desc = document.getElementById('f-desc').value;
    m.description = desc;
    saveModule(m);
  }
}
async function deleteModule(){if(!S.selected)return;if(!confirm('Usunąć moduł?'))return;await api.del('/api/modules/'+S.selected);S.selected=null;loadAll();}

// ============ DOKUMENTACJA ============
async function openDoc(){
  if (!S.selected) return;
  const m = S.modules.find(x=>x.id===S.selected);
  const firstLine = (m.title || '').split('\n')[0]; document.getElementById('doc-module-title').textContent = firstLine;
  const displayStatus = getDisplayedModuleStatus(m);
  document.getElementById('doc-status').textContent = window.t('status.label') + ': ' + getStatusLabel(displayStatus);
    S.descEntries = [];
    S.descEntries = [];
  S.descEntries = parseDesc(m.description||'');
    S.notesEntries = [];
  // Odśwież UI – wyczyść input
  var inp = document.getElementById('doc-desc-input');
  if (inp) inp.value = '';
  renderDescEntries();
  S.notesEntries = parseNotes(m.notes||'');
  renderNotesEntries();
  document.getElementById('doc-view').classList.add('active');
  loadDocFiles();
}
function parseDesc(raw) { if(!raw||!raw.trim())return[]; return raw.split('\n\n').filter(t=>t.trim()).map(t=>({text:t.trim()})); }
function parseNotes(raw) { if(!raw||!raw.trim())return[]; const e=[],l=raw.split('\n');let d='',t='';for(const ln of l){const m=ln.match(/^\[(.+?)\]\s?(.*)/);if(m){if(t.trim())e.push({date:d,text:t.trim()});d=m[1];t=m[2]+'\n';}else{t+=ln+'\n';}}if(t.trim())e.push({date:d,text:t.trim()});return e; }
function renderDescEntries(){const c=document.getElementById('doc-desc-entries');if(!c)return;c.textContent='';S.descEntries.forEach((e,i)=>{const it=document.createElement('div');it.className='entry-item';const te=document.createElement('span');te.className='entry-text';te.textContent=e.text;it.appendChild(te);const db=document.createElement('button');db.className='entry-del';db.textContent='✕';db.onclick=()=>{S.descEntries.splice(i,1);renderDescEntries();saveDoc();saveDoc();};it.appendChild(db);c.appendChild(it);});}
function addDescEntry(){const inp=document.getElementById('doc-desc-input');if(!inp)return;const tx=inp.value.trim();if(!tx)return;S.descEntries.push({text:tx});inp.value='';renderDescEntries();saveDoc();}
function renderNotesEntries(){const c=document.getElementById('doc-entries');if(!c)return;c.textContent='';let ld='';S.notesEntries.forEach((e,i)=>{const day=e.date.slice(0,10);if(day&&day!==ld){const dh=document.createElement('div');dh.className='entry-date center';dh.textContent='📅 '+e.date.slice(0,16);c.appendChild(dh);ld=day;}const it=document.createElement('div');it.className='entry-item';if(e.date){const tl=document.createElement('span');tl.className='entry-date';tl.textContent=e.date.slice(11,16);it.appendChild(tl);}const te=document.createElement('span');te.className='entry-text';te.textContent=e.text;it.appendChild(te);const db=document.createElement('button');db.className='entry-del';db.textContent='✕';db.onclick=()=>{S.notesEntries.splice(i,1);renderNotesEntries();saveDoc();saveDoc();};it.appendChild(db);c.appendChild(it);});}
function addDocEntry(){const inp=document.getElementById('doc-new-entry');if(!inp)return;const tx=inp.value.trim();if(!tx)return;const now=new Date(),p=n=>(n<10?'0':'')+n;const ds=now.getFullYear()+'-'+p(now.getMonth()+1)+'-'+p(now.getDate())+' '+p(now.getHours())+':'+p(now.getMinutes());S.notesEntries.push({date:ds,text:tx});inp.value='';renderNotesEntries();saveDoc();}
async function saveDoc(){const m=S.modules.find(x=>x.id===S.selected);if(!m)return;m.description=S.descEntries.map(e=>e.text).join("\n\n");m.notes=S.notesEntries.map(e=>"["+e.date+"] "+e.text).join("\n");const updated=await api.put("/api/modules/"+m.id,{title:m.title,description:m.description,status:m.status,notes:m.notes});Object.assign(m,updated);await loadAll();saveToFB();loadDocFiles();saveToFB();const btn=document.querySelector(".btn-save-doc");if(btn){btn.textContent="✅ Zapisano!";setTimeout(()=>btn.textContent="💾 Zapisz wszystko",1500);}}
function closeDoc(){document.getElementById('doc-view').classList.remove('active');}

async function loadDocFiles(){if(!S.selected)return;const files=await api.get('/api/modules/'+S.selected+'/files');const c=document.getElementById('doc-files');if(!c)return;c.textContent='';files.forEach(f=>{const b=document.createElement('div');b.className='file-block';const h=document.createElement('div');h.className='fb-header';const n=document.createElement('strong');n.textContent='📄 '+f.filename;const btns=document.createElement('div');const copy=document.createElement('button');copy.textContent='📋';copy.style.cssText='border:none;background:none;cursor:pointer;font-size:15px;margin-right:4px';copy.onclick=()=>{navigator.clipboard.writeText(f.content);copy.textContent='✅';setTimeout(()=>copy.textContent='📋',1000);};const del=document.createElement('button');del.className='btn-delete-file';del.textContent='✕';del.onclick=()=>deleteDocFile(f.id);btns.appendChild(copy);btns.appendChild(del);h.appendChild(n);h.appendChild(btns);const pre=document.createElement('pre');pre.textContent=f.content;b.appendChild(h);b.appendChild(pre);c.appendChild(b);});}
async function addDocFile(){
  const fn=document.getElementById('doc-filename').value.trim();
  const fc=document.getElementById('doc-filecontent').value;
  if(!fn||!S.selected)return;
  await api.post('/api/modules/'+S.selected+'/files',{filename:fn,content:fc});
  document.getElementById('doc-filename').value='';
  document.getElementById('doc-filecontent').value='';
  loadDocFiles();
}

async function _saveToFB() {
  if (!S.pid) return;
  var fbToken = localStorage.getItem("fb_token");
  if (!fbToken) return;
  try {
    var url = "/api/projects/"+S.pid+"/save-to-fb";
    if (fbFolder) url += "?folder=" + encodeURIComponent(fbFolder);
    var r = await fetch(url, {
      method: "POST",
      headers: {"Authorization": "Bearer "+AUTH_TOKEN, "X-FB-Token": fbToken}
    });
    var data = await r.json();
    if (data.ok) { console.log("Zapisano do FB:", data.filename); }
  } catch(e) { console.error("Błąd zapisu do FB:", e); }
}

function saveToFB() {
  saveQueue = saveQueue.then(_saveToFB).catch(function(){});
}
async function deleteDocFile(id){await api.del('/api/files/'+id);loadDocFiles();saveToFB();}


function setZoom(v){S.zoom=parseFloat(v);var el=document.getElementById('zoom-label');if(el)el.textContent=Math.round(S.zoom*100)+'%';renderCanvas();}
const initializeApp = async function(){
  if (window.KICIA_DESKTOP) {
    const authScreen = document.getElementById("auth-screen");
    if (authScreen) authScreen.classList.add("hidden");
  }

  try {
    S.sidebarLocked = localStorage.getItem("kiciagraf_sidebar") === "1";
  } catch (_) {
    S.sidebarLocked = false;
  }
  if (S.sidebarLocked) document.getElementById("sidebar").classList.add("collapsed");
  applyFont();
  document.getElementById("font-size").addEventListener("change",function(){S.font=parseInt(this.value);applyFont();renderCanvas();});
  document.getElementById("canvas-wrap").addEventListener("wheel",function(e){if(e.ctrlKey){e.preventDefault();S.zoom=Math.max(0.1,Math.min(5,S.zoom+(e.deltaY>0?-0.1:0.1)));renderCanvas();}},{passive:false});
    // Tryb lokalnej aplikacji pywebview nie korzysta z logowania REST.
    if (window.KICIA_DESKTOP) {
      document.getElementById("auth-screen").classList.add("hidden");
      return;
    }

    // Auto-login przy starcie
    (async function autoLogin() {
        const savedToken = localStorage.getItem("kiciagraf_token");
        const savedLogin = localStorage.getItem("kiciagraf_login");
        const savedAdmin = localStorage.getItem("kiciagraf_admin");
        if (savedToken && savedLogin) {
            try {
                const testResp = await fetch("/api/projects", {
                    headers: { "Authorization": "Bearer " + savedToken }
                });
                if (testResp.ok) {
                    AUTH_TOKEN = savedToken;
                    AUTH_LOGIN = savedLogin;
                    AUTH_ADMIN = (savedAdmin === "1");
                    document.getElementById("auth-screen").classList.add("hidden");
                    await loadProjects();
                    console.log("Auto-login OK:", AUTH_LOGIN);
                    loadFBFiles();
                } else {
                    localStorage.removeItem("kiciagraf_token");
                    localStorage.removeItem("kiciagraf_login");
                    localStorage.removeItem("kiciagraf_admin");
                    document.getElementById("auth-screen").classList.remove("hidden");
                }
            } catch (e) {
                console.error("Błąd auto-login:", e);
                document.getElementById("auth-screen").classList.remove("hidden");
            }
        } else {
            document.getElementById("auth-screen").classList.remove("hidden");
        }
    })();
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeApp, { once: true });
} else {
  initializeApp();
}
// ============ KANBAN ============
let kanbanMode = false;
function toggleKanban() {
  kanbanMode = !kanbanMode;
  document.getElementById('kanban-view').classList.toggle('active', kanbanMode);
  document.getElementById('canvas-wrap').style.display = kanbanMode ? 'none' : 'block';
  if (kanbanMode) {
    if (currentParent) {
      var pm = S.modules.find(function(x){return x.id===currentParent});
      kanbanParentTitle = pm ? pm.title.split('\n')[0] : 'Moduł';
    }
    renderKanban();
  } else {
    kanbanParentTitle = null;
  }
}

function openKanbanDocumentation(moduleId) {
  if (!S.project || !Array.isArray(S.project.modules)) return;
  const module = S.project.modules.find(item => String(item.id) === String(moduleId));
  if (!module || typeof window.openDoc !== "function") return;

  S.selected = module.id;
  window.openDoc();
}

function addKanbanDocumentationIndicators() {
  const projectModules = S.project && Array.isArray(S.project.modules)
    ? S.project.modules
    : [];
  const attachments = S.project && Array.isArray(S.project.attachments)
    ? S.project.attachments
    : [];

  const childrenByParent = new Map();

  projectModules.forEach(module => {
    const key = String(module.parent_id ?? "");
    if (!childrenByParent.has(key)) childrenByParent.set(key, []);
    childrenByParent.get(key).push(module);
  });

  function collectSubtree(root) {
    const result = [];
    const visited = new Set();

    function visit(module) {
      const id = String(module.id);
      if (visited.has(id)) return;
      visited.add(id);
      result.push(module);

      (childrenByParent.get(id) || []).forEach(visit);
    }

    visit(root);
    return result;
  }

  document.querySelectorAll(".kanban-card[data-modid]").forEach(card => {
    const root = projectModules.find(
      module => String(module.id) === card.dataset.modid
    );
    if (!root) return;

    const materials = collectSubtree(root).flatMap(module => {
      const items = [];
      const title = (module.title || "Bez nazwy").split("\n")[0];

      if (String(module.description || "").trim()) {
        items.push({ icon: "📘", label: title, moduleId: module.id, kind: "Opis" });
      }
      if (String(module.notes || "").trim()) {
        items.push({ icon: "📝", label: title, moduleId: module.id, kind: "Dziennik zmian" });
      }
      if (attachments.some(file => String(file.module_id) === String(module.id))) {
        items.push({ icon: "📎", label: title, moduleId: module.id, kind: "Załączniki" });
      }

      return items;
    });

    if (!materials.length) return;

    const container = document.createElement("div");
    container.className = "kanban-doc-indicators";

    materials.forEach(item => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "kanban-doc-indicator";
      button.textContent = item.icon + " " + item.label;
      button.title = item.kind + " — " + item.label + ". Kliknij, aby otworzyć.";
      button.addEventListener("click", event => {
        event.stopPropagation();
        openKanbanDocumentation(item.moduleId);
      });
      container.appendChild(button);
    });

    card.appendChild(container);
  });
}

function renderKanban() {
  const cols = document.getElementById('kanban-columns');
  if (!cols) return;
  const statuses = ['red','yellow','blue','green','gray','brown','purple','white','orange'];
  const labels = statuses.map(status => getStatusLabel(status));
  var parents = {};
  S.modules.forEach(function(m){ m.finalStatus = m.parent_color || m.status; if(m.parent_color) parents[m.id]=true; });
  var headerHtml = '';
  if (kanbanParentTitle) {
    headerHtml = '<div style="padding:4px 16px;background:var(--surface);border-bottom:1px solid var(--border);margin-bottom:8px"><a href="#" onclick="event.stopPropagation();leaveModule();loadAll().then(function(){renderKanban();});return false;" style="color:var(--text);text-decoration:none;display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:8px;font-size:20px;transition:filter 0.15s" onmouseover="this.style.filter=\'brightness(0.88)\'" onmouseout="this.style.filter=\'none\'">📋 '+(S.projects.find(function(p){return p.id===S.pid})?.name||'Projekt')+' › '+kanbanParentTitle+'</a></div>';
  }
  var bc = document.getElementById('kanban-breadcrumb');
  if (bc) {
    bc.innerHTML = headerHtml;
    bc.style.display = headerHtml ? 'block' : 'none';
  }
  cols.innerHTML = statuses.map((s,i) => {
    const mods = S.modules.filter(m => m.finalStatus === s);
    return '<div class="kanban-col '+s+'"><div class="kanban-col-header">'+labels[i]+' ('+mods.length+')</div><div class="kanban-col-cards" data-status="'+s+'" ondragover="event.preventDefault()" ondrop="dropOnKanban(event,\''+s+'\')">'+mods.map(m => '<div class="kanban-card" draggable="true" data-modid="'+m.id+'" style="background:'+({"red":"#FBE8E8","yellow":"#FCF5E0","blue":"#E4EDFA","green":"#E8F5EC","gray":"#ECEBE8","brown":"#F2E8DA","purple":"#ECE3F2","white":"#FFFFFF","orange":"#FBE8DA"}[m.parent_color || m.status] || '#fff')+'" ondragstart="dragKanbanCard(event,'+m.id+')" ondragend="endKanbanCardDrag(event)" onclick="selectModule('+m.id+');toggleKanban();"><div style="display:flex;flex-direction:column">'+(parents[m.id]?'<div style="display:flex;gap:2px;margin-bottom:4px"><button onclick="event.stopPropagation();enterModule('+m.id+');toggleKanban();" style="flex:1;padding:4px 0;border:none;border-radius:4px;background:#e8e6dc;cursor:pointer;font-size:13px;transition:filter 0.15s" onmouseover="this.style.filter=\'brightness(0.88)\'" onmouseout="this.style.filter=\'none\'" title="Wejdź do modułu">📁 Wejdź</button><button onclick="event.stopPropagation();enterModule('+m.id+');setTimeout(function(){renderKanban();},400);" style="flex:1;padding:4px 0;border:none;border-radius:4px;background:#e8e6dc;cursor:pointer;font-size:13px;transition:filter 0.15s" onmouseover="this.style.filter=\'brightness(0.88)\'" onmouseout="this.style.filter=\'none\'" title="Tablica modułu">📋 Tablica</button></div>':'')+'<span style="font-size:18px;word-break:break-word">'+(m.title||'').split('\n')[0]+'</span></div></div>').join('')+'</div></div>';
  }).join('');
  addKanbanDocumentationIndicators();
}

window.addEventListener("kicia-language-changed", function () {
  document.querySelectorAll("#f-status [data-status-code]").forEach(function (button) {
    button.textContent = getStatusLabel(button.dataset.statusCode);
  });

  const selectedModule = S.modules.find(function (module) {
    return module.id === S.selected;
  });

  const docStatus = document.getElementById("doc-status");
  if (docStatus && selectedModule &&
      document.getElementById("doc-view")?.classList.contains("active")) {
    docStatus.textContent =
      window.t("status.label") + ": " +
      getStatusLabel(getDisplayedModuleStatus(selectedModule));
  }

  const saveState = document.getElementById("doc-save-state");
  if (saveState && saveState.dataset.saveState) {
    const saveKeys = {
      ready: "common.ready",
      saving: "doc.saving",
      saved: "doc.saved",
      error: "doc.save_error"
    };
    const key = saveKeys[saveState.dataset.saveState];
    if (key) saveState.textContent = window.t(key);
  }

  const minimapToggle = document.getElementById("minimap-toggle");
  if (minimapToggle) {
    minimapToggle.title = window.t("minimap.toggle_hint");
  }

  if (document.getElementById("kanban-view")?.classList.contains("active")) {
    renderKanban();
  }
});

let kanbanDragPreview = null;

function dragKanbanCard(e, modId) {
  const card = e.currentTarget;
  if (!card || !e.dataTransfer) return;

  e.dataTransfer.setData('text/plain', String(modId));
  e.dataTransfer.effectAllowed = 'move';

  card.classList.add('is-dragging');

  if (kanbanDragPreview) kanbanDragPreview.remove();

  const rect = card.getBoundingClientRect();
  const preview = card.cloneNode(true);
  preview.classList.remove('is-dragging');
  preview.classList.add('kanban-drag-preview');
  preview.removeAttribute('draggable');
  preview.removeAttribute('onclick');
  preview.removeAttribute('ondragstart');
  preview.removeAttribute('ondragend');

  preview.querySelectorAll('button').forEach(button => {
    button.removeAttribute('onclick');
  });

  preview.style.position = 'fixed';
  preview.style.left = '0';
  preview.style.top = '0';
  preview.style.width = rect.width + 'px';
  preview.style.height = rect.height + 'px';
  preview.style.maxHeight = 'none';
  preview.style.zIndex = '99999';
  preview.style.pointerEvents = 'none';

  document.body.appendChild(preview);
  kanbanDragPreview = preview;

  const offsetX = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
  const offsetY = Math.max(0, Math.min(e.clientY - rect.top, rect.height));

  e.dataTransfer.setDragImage(preview, offsetX, offsetY);

  // Chromium musi przechwycić obraz, gdy element jest jeszcze widoczny.
  setTimeout(() => {
    if (preview.isConnected) preview.style.display = 'none';
  }, 100);
}

function endKanbanCardDrag(e) {
  if (e.currentTarget) e.currentTarget.classList.remove('is-dragging');

  if (kanbanDragPreview) {
    kanbanDragPreview.remove();
    kanbanDragPreview = null;
  }
}
async function dropOnKanban(e, newStatus) {
  e.preventDefault();
  const modId = parseInt(e.dataTransfer.getData('text/plain'));
  const m = S.modules.find(x => x.id === modId);
  if (m && m.status !== newStatus) { m.status = newStatus; await saveModule(m); renderKanban(); }
}

// ============ MINI-MAPA ============
setTimeout(function() {
  var wrap = document.getElementById('canvas-wrap');
  var mm = document.createElement('div'); mm.id = 'minimap';
  var savedRight = null;
  var savedBottom = null;
  try {
    savedRight = localStorage.getItem('mm_right');
    savedBottom = localStorage.getItem('mm_bottom');
  } catch (_) {}
  if (savedRight) {
    mm.style.setProperty('right', savedRight, 'important');
  }
  if (savedBottom) {
    mm.style.setProperty('bottom', savedBottom, 'important');
  }
  mm.innerHTML = '<canvas id="minimap-canvas"></canvas><div class="viewport" id="minimap-vp"></div>';
  document.body.appendChild(mm);
  var toggle = document.createElement('button'); toggle.id = 'minimap-toggle'; toggle.textContent = '🗺';
  toggle.title = window.t("minimap.toggle_hint");
  toggle.style.cursor = 'grab';
  if (savedRight) toggle.style.right = savedRight;
  if (savedBottom) toggle.style.bottom = (parseInt(savedBottom) + 130) + 'px';
  
  var toggleDragged = false;
  toggle.onclick = function(e) {
    if (toggleDragged) { toggleDragged = false; return; }
    mm.style.display = mm.style.display === 'none' ? 'block' : 'none';
  };
  
  toggle.onmousedown = function(e) {
    toggleDragged = false;
    var startX = e.clientX, startY = e.clientY;
    var origRight = parseInt(mm.style.right) || 400;
    var origBottom = parseInt(mm.style.bottom) || 16;
    toggle.style.cursor = 'grabbing';
    
    function move(ev) {
      if (Math.abs(ev.clientX - startX) > 3 || Math.abs(ev.clientY - startY) > 3) {
        toggleDragged = true;
      }
      var newRight = Math.max(10, Math.min(window.innerWidth - 200, origRight - (ev.clientX - startX)));
      var newBottom = Math.max(10, Math.min(window.innerHeight - 150, origBottom - (ev.clientY - startY)));
      mm.style.right = newRight + 'px';
      mm.style.bottom = newBottom + 'px';
      toggle.style.right = newRight + 'px';
      toggle.style.bottom = (newBottom + 130) + 'px';
    }
    function up() {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
      toggle.style.cursor = 'grab';
      try {
        localStorage.setItem('mm_right', mm.style.right);
        localStorage.setItem('mm_bottom', mm.style.bottom);
      } catch (_) {}
    }
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  };
  document.body.appendChild(toggle);
  
  function update() {
    var mc = document.getElementById('minimap-canvas'), vp = document.getElementById('minimap-vp');
    if (!mc || !vp) return;
    mc.width = 180; mc.height = 120;
    var ctx = mc.getContext('2d');
    ctx.fillStyle = '#1a1a2e'; ctx.fillRect(0, 0, 180, 120);
    var cols = {red:'#F3C2C2',yellow:'#F6E7B8',blue:'#C9D9F2',green:'#CFE8D6',gray:'#D9D7D2',brown:'#E5D5C0',purple:'#D5C4E0',white:'#FAFAFA',orange:'#F0A060'};
    S.modules.forEach(function(m) {
      ctx.fillStyle = cols[m.status] || '#ccc';
      ctx.fillRect(m.x/3000*180, m.y/3000*120, Math.max(3,(m.w||180)/3000*180), Math.max(2,(m.h||100)/3000*120));
    });
    vp.style.left = (wrap.scrollLeft/3000*180)+'px';
    vp.style.top = (wrap.scrollTop/3000*120)+'px';
    vp.style.width = (wrap.clientWidth/3000*180)+'px';
    vp.style.height = (wrap.clientHeight/3000*120)+'px';
  }
  update();
  wrap.addEventListener('scroll', update);
  setInterval(update, 2000);
  var mmDragTimer = null;
  var mmDragging = false;
  var mmMouseDown = false;
  
  mm.onmousedown = function(e) {
    mmMouseDown = true;
    var r = mm.getBoundingClientRect();
    wrap.scrollTo((e.clientX-r.left)/180*3000-wrap.clientWidth/2, (e.clientY-r.top)/120*3000-wrap.clientHeight/2);
    
    mmDragTimer = setTimeout(function() {
      if (!mmMouseDown) return;
      mmDragging = true;
      mm.style.boxShadow = '0 0 0 4px rgba(100,150,255,0.6)';
    }, 250);
  };
  
  document.addEventListener('mousemove', function(e) {
    if (!mmDragging) return;
    var r = mm.getBoundingClientRect();
    wrap.scrollTo((e.clientX-r.left)/180*3000-wrap.clientWidth/2, (e.clientY-r.top)/120*3000-wrap.clientHeight/2);
  });
  
  document.addEventListener('mouseup', function() {
    mmMouseDown = false;
    if (mmDragTimer) { clearTimeout(mmDragTimer); mmDragTimer = null; }
    mmDragging = false;
    mm.style.boxShadow = '';
  });
}, 1000);

// ============ EKSPORT PNG ============
function exportPNG() {
  var canvas = document.getElementById('canvas');
  var wrap = document.getElementById('canvas-wrap');
  
  // Znajdź obszar z modułami
  var minX = 3000, minY = 3000, maxX = 0, maxY = 0;
  S.modules.forEach(function(m) {
    if (m.x < minX) minX = m.x;
    if (m.y < minY) minY = m.y;
    if (m.x + (m.w||180) > maxX) maxX = m.x + (m.w||180);
    if (m.y + (m.h||100) > maxY) maxY = m.y + (m.h||100);
  });
  if (minX === 3000) { minX = 0; minY = 0; maxX = 1000; maxY = 600; }
  
  var pad = 30;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(3000, maxX + pad);
  maxY = Math.min(3000, maxY + pad);
  
  var w = maxX - minX, h = maxY - minY;
  
  // Tymczasowo ustaw canvas bez transform
  var origTransform = canvas.style.transform;
  var origScroll = { left: wrap.scrollLeft, top: wrap.scrollTop };
  canvas.style.transform = 'none';
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  canvas.style.left = -minX + 'px';
  canvas.style.top = -minY + 'px';
  canvas.style.position = 'relative';
  
  // Użyj html2canvas
  var script = document.createElement('script');
  script.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
  script.onload = function() {
    html2canvas(canvas, {
      backgroundColor: '#ffffff',
      width: w, height: h,
      x: 0, y: 0
    }).then(function(img) {
      var a = document.createElement('a');
      a.href = img.toDataURL('image/png');
      a.download = 'kiciagraf-' + new Date().toISOString().slice(0,10) + '.png';
      a.click();
      
      // Przywróć
      canvas.style.transform = origTransform;
      canvas.style.width = '3000px';
      canvas.style.height = '3000px';
      canvas.style.left = '';
      canvas.style.top = '';
      canvas.style.position = '';
      wrap.scrollTo(origScroll.left, origScroll.top);
    });
  };
  document.head.appendChild(script);
}

// ============ EKSPORT SVG / DRUKUJ ============
function printGraph() {
  var cols = {red:'#F3C2C2',yellow:'#F6E7B8',blue:'#C9D9F2',green:'#CFE8D6',gray:'#D9D7D2',brown:'#E5D5C0',purple:'#D5C4E0',white:'#FAFAFA',orange:'#F0A060'};
  var name = S.projects.find(function(p){return p.id===S.pid})?.name || 'KiciaGraf';
  
  // Oblicz obszar grafu
  var minX=3000,minY=3000,maxX=0,maxY=0;
  S.modules.forEach(function(m){if(m.x<minX)minX=m.x;if(m.y<minY)minY=m.y;if(m.x+(m.w||180)>maxX)maxX=m.x+(m.w||180);if(m.y+(m.h||100)>maxY)maxY=m.y+(m.h||100);});
  if(minX===3000){minX=0;minY=0;maxX=800;maxY=400;}
  var pad=40;minX-=pad;minY-=pad;maxX+=pad;maxY+=pad;
  
  // SVG
  var svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+(maxX-minX)+'" height="'+(maxY-minY)+'" viewBox="'+minX+' '+minY+' '+(maxX-minX)+' '+(maxY-minY)+'">';
  svg+='<rect width="'+(maxX-minX)+'" height="'+(maxY-minY)+'" fill="#fafafa"/>';
  S.connections.forEach(function(c){
    var f=S.modules.find(function(m){return m.id===c.from_module}),t=S.modules.find(function(m){return m.id===c.to_module});
    if(!f||!t)return;
    var fx=f.x+(f.w||180)/2,fy=f.y+(f.h||100)/2,tx=t.x+(t.w||180)/2,ty=t.y+(t.h||100)/2,mx=(fx+tx)/2,my=(fy+ty)/2,ang=Math.atan2(ty-fy,tx-fx),dir=c.direction||'BOTH',as=16;
    svg+='<line x1="'+fx+'" y1="'+fy+'" x2="'+tx+'" y2="'+ty+'" stroke="#555" stroke-width="3"/>';
    function arr(an,cx,cy){var p=[[cx+Math.cos(an)*as,cy+Math.sin(an)*as],[cx+Math.cos(an+2.5)*as*0.4,cy+Math.sin(an+2.5)*as*0.4],[cx+Math.cos(an-2.5)*as*0.4,cy+Math.sin(an-2.5)*as*0.4]];return'<polygon points="'+p.map(function(x){return x.join(',')}).join(' ')+'" fill="#555"/>';}
    if(dir==='A_TO_B'||dir==='BOTH')svg+=arr(ang,mx,my);
    if(dir==='B_TO_A'||dir==='BOTH')svg+=arr(ang+Math.PI,mx,my);
  });
  S.modules.forEach(function(m){var t=(m.title||'').split('\n')[0];svg+='<rect x="'+m.x+'" y="'+m.y+'" width="'+(m.w||180)+'" height="'+(m.h||100)+'" rx="14" fill="'+(cols[m.status]||'#ddd')+'" stroke="#bbb" stroke-width="1"/>';svg+='<text x="'+(m.x+12)+'" y="'+(m.y+22)+'" font-family="sans-serif" font-size="14" font-weight="bold" fill="#333">'+t.replace(/</g,'&lt;').replace(/>/g,'&gt;')+'</text>';});
  svg+='</svg>';
  
  // Tabela modułów
  var rows='';
  S.modules.forEach(function(m){var t=(m.title||'').split('\n')[0];rows+='<tr><td style="padding:8px 12px;border:1px solid #ddd"><strong>'+t.replace(/</g,'&lt;')+'</strong></td><td style="padding:8px 12px;border:1px solid #ddd;background:'+(cols[m.status]||'#ddd')+'">'+m.status+'</td><td style="padding:8px 12px;border:1px solid #ddd;text-align:center">'+S.connections.filter(function(c){return c.from_module===m.id||c.to_module===m.id}).length+'</td></tr>';});
  
  var legend='<div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:16px;font-size:15px">';
  [{c:'#F3C2C2',l:'Do zrobienia'},{c:'#F6E7B8',l:'W trakcie'},{c:'#C9D9F2',l:'Gotowe'},{c:'#CFE8D6',l:'Przetestowane'},{c:'#D9D7D2',l:'Nieaktywne'},{c:'#E5D5C0',l:'Do weryfikacji'},{c:'#D5C4E0',l:'Eksperymentalne'},{c:'#FAFAFA',l:'Koncepcyjne'},{c:'#F0A060',l:'Uszkodzone'}].forEach(function(x){legend+='<span style="display:flex;align-items:center;gap:4px"><span style="width:14px;height:14px;border-radius:3px;background:'+x.c+';border:1px solid #ccc"></span>'+x.l+'</span>';});
  legend+='</div>';
  
  var html='<!DOCTYPE html><html><head><meta charset="utf-8"><title>'+name+'</title><style>body{font-family:system-ui,sans-serif;padding:30px;color:#333;max-width:1200px;margin:0 auto}h1{font-size:22px}.date{color:#888;font-size:15px;margin-bottom:20px}table{border-collapse:collapse;width:100%;margin-top:20px}th{background:#f5f5f5;padding:10px 12px;border:1px solid #ddd;text-align:left;font-size:15px}@media print{body{padding:0}}</style></head><body><h1>📊 '+name+'</h1><div class="date">'+new Date().toISOString().slice(0,16)+' | Modułów: '+S.modules.length+' | Połączeń: '+S.connections.length+'</div>'+svg+legend+'<table><thead><tr><th>Nazwa</th><th>Status</th><th>🔗</th></tr></thead><tbody>'+rows+'</tbody></table></body></html>';
  
  if (window.KICIA_DESKTOP && window.KiciaDesktop && typeof window.KiciaDesktop.exportPdf === 'function') {
    window.KiciaDesktop.exportPdf(html, name.replace(/[^a-z0-9_-]/gi, '_') + '-graf.pdf');
  } else {
    alert('Eksport PDF jest dostępny w aplikacji desktopowej.');
  }
}




function printKanban() {
  var name = S.projects.find(function(p){return p.id===S.pid})?.name || 'KiciaGraf';
  var cols = {red:'#F3C2C2',yellow:'#F6E7B8',blue:'#C9D9F2',green:'#CFE8D6',gray:'#D9D7D2',brown:'#E5D5C0',purple:'#D5C4E0',white:'#FAFAFA',orange:'#F0A060'};
  var labels = {red:'Do zrobienia',yellow:'W trakcie',blue:'Gotowe',green:'Przetestowane',gray:'Nieaktywne',brown:'Do weryfikacji',purple:'Eksperymentalne',white:'Koncepcyjne',orange:'Uszkodzone'};
  var statuses = ['red','yellow','blue','green','gray','brown','purple','white','orange'];
  var kanbanHtml = '<div style="display:flex;gap:10px;flex-wrap:wrap">';
  statuses.forEach(function(s) {
    S.modules.forEach(function(m){ m.finalStatus = m.parent_color || m.status; });
  var mods = S.modules.filter(function(m){return m.finalStatus===s});
    // Sprawdź które moduły mają dzieci (dla ikonki)
    var parents = {};
    S.modules.forEach(function(m){ if(m.parent_color) parents[m.id]=true; });
    kanbanHtml += '<div style="flex:1;min-width:150px;max-width:200px;border:1px solid #ddd;border-radius:8px;overflow:hidden;margin-bottom:10px"><div style="background:'+cols[s]+';padding:10px;font-weight:500;font-size:13px;text-align:center">'+labels[s]+' ('+mods.length+')</div><div style="padding:6px">';
    mods.forEach(function(m) {var t=(m.title||'').split('\n')[0];kanbanHtml+='<div style="padding:6px 8px;margin-bottom:4px;background:'+cols[s]+';border-radius:4px;font-size:11px;opacity:0.85">'+t.replace(/</g,'&lt;')+'</div>';});
    kanbanHtml += '</div></div>';
  });
  kanbanHtml += '</div>';
  var html='<!DOCTYPE html><html><head><meta charset="utf-8"><title>'+name+' - Kanban</title><style>body{font-family:system-ui,sans-serif;padding:20px;color:#333}h1{font-size:20px}.date{color:#888;font-size:11px;margin-bottom:16px}@media print{body{padding:5px}}</style></head><body><h1>📋 '+name+'</h1><div class="date">'+new Date().toISOString().slice(0,16)+' | Modułów: '+S.modules.length+'</div>'+kanbanHtml+'</body></html>';
  if (window.KICIA_DESKTOP && window.KiciaDesktop && typeof window.KiciaDesktop.exportPdf === 'function') {
    window.KiciaDesktop.exportPdf(html, name.replace(/[^a-z0-9_-]/gi, '_') + '-kanban.pdf');
  } else {
    alert('Eksport PDF jest dostępny w aplikacji desktopowej.');
  }
}

function downloadKanban() {
  var name = S.projects.find(function(p){return p.id===S.pid})?.name || 'KiciaGraf';
  var cols = {red:'#F3C2C2',yellow:'#F6E7B8',blue:'#C9D9F2',green:'#CFE8D6',gray:'#D9D7D2',brown:'#E5D5C0',purple:'#D5C4E0',white:'#FAFAFA',orange:'#F0A060'};
  var labels = {red:'Do zrobienia',yellow:'W trakcie',blue:'Gotowe',green:'Przetestowane',gray:'Nieaktywne',brown:'Do weryfikacji',purple:'Eksperymentalne',white:'Koncepcyjne',orange:'Uszkodzone'};
  var statuses = ['red','yellow','blue','green','gray','brown','purple','white','orange'];
  var kanbanHtml = '<div style="display:flex;gap:10px;flex-wrap:wrap">';
  statuses.forEach(function(s) {
    S.modules.forEach(function(m){ m.finalStatus = m.parent_color || m.status; });
  var mods = S.modules.filter(function(m){return m.finalStatus===s});
    // Sprawdź które moduły mają dzieci (dla ikonki)
    var parents = {};
    S.modules.forEach(function(m){ if(m.parent_color) parents[m.id]=true; });
    kanbanHtml += '<div style="flex:1;min-width:150px;max-width:200px;border:1px solid #ddd;border-radius:8px;overflow:hidden;margin-bottom:10px"><div style="background:'+cols[s]+';padding:10px;font-weight:500;font-size:13px;text-align:center">'+labels[s]+' ('+mods.length+')</div><div style="padding:6px">';
    mods.forEach(function(m) {var t=(m.title||'').split('\n')[0];kanbanHtml+='<div style="padding:6px 8px;margin-bottom:4px;background:'+cols[s]+';border-radius:4px;font-size:11px;opacity:0.85">'+t.replace(/</g,'&lt;')+'</div>';});
    kanbanHtml += '</div></div>';
  });
  kanbanHtml += '</div>';
  var html='<!DOCTYPE html><html><head><meta charset="utf-8"><title>'+name+' - Kanban</title><style>body{font-family:system-ui,sans-serif;padding:20px;color:#333}h1{font-size:20px}.date{color:#888;font-size:11px;margin-bottom:16px}@media print{body{padding:5px}}</style></head><body><h1>📋 '+name+'</h1><div class="date">'+new Date().toISOString().slice(0,16)+' | Modułów: '+S.modules.length+'</div>'+kanbanHtml+'</body></html>';
  var a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([html],{type:'text/html'}));
  a.download=name.replace(/[^a-z0-9]/gi,'_')+'-kanban.html';
  a.click();
}

function downloadGraph() {
  var cols = {red:'#F3C2C2',yellow:'#F6E7B8',blue:'#C9D9F2',green:'#CFE8D6',gray:'#D9D7D2',brown:'#E5D5C0',purple:'#D5C4E0',white:'#FAFAFA',orange:'#F0A060'};
  var name = S.projects.find(function(p){return p.id===S.pid})?.name || 'KiciaGraf';
  var minX=3000,minY=3000,maxX=0,maxY=0;
  S.modules.forEach(function(m){if(m.x<minX)minX=m.x;if(m.y<minY)minY=m.y;if(m.x+(m.w||180)>maxX)maxX=m.x+(m.w||180);if(m.y+(m.h||100)>maxY)maxY=m.y+(m.h||100);});
  if(minX===3000){minX=0;minY=0;maxX=800;maxY=400;}
  var pad=40;minX-=pad;minY-=pad;maxX+=pad;maxY+=pad;
  var svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+(maxX-minX)+'" height="'+(maxY-minY)+'" viewBox="'+minX+' '+minY+' '+(maxX-minX)+' '+(maxY-minY)+'"><rect width="'+(maxX-minX)+'" height="'+(maxY-minY)+'" fill="#fafafa"/>';
  S.connections.forEach(function(c){var f=S.modules.find(function(m){return m.id===c.from_module}),t=S.modules.find(function(m){return m.id===c.to_module});if(!f||!t)return;var fx=f.x+(f.w||180)/2,fy=f.y+(f.h||100)/2,tx=t.x+(t.w||180)/2,ty=t.y+(t.h||100)/2,mx=(fx+tx)/2,my=(fy+ty)/2,ang=Math.atan2(ty-fy,tx-fx),dir=c.direction||'BOTH',as=16;svg+='<line x1="'+fx+'" y1="'+fy+'" x2="'+tx+'" y2="'+ty+'" stroke="#555" stroke-width="3"/>';function arr(an,cx,cy){var p=[[cx+Math.cos(an)*as,cy+Math.sin(an)*as],[cx+Math.cos(an+2.5)*as*0.4,cy+Math.sin(an+2.5)*as*0.4],[cx+Math.cos(an-2.5)*as*0.4,cy+Math.sin(an-2.5)*as*0.4]];return'<polygon points="'+p.map(function(x){return x.join(',')}).join(' ')+'" fill="#555"/>';}if(dir==='A_TO_B'||dir==='BOTH')svg+=arr(ang,mx,my);if(dir==='B_TO_A'||dir==='BOTH')svg+=arr(ang+Math.PI,mx,my);});S.modules.forEach(function(m){var t=(m.title||'').split('\n')[0];svg+='<rect x="'+m.x+'" y="'+m.y+'" width="'+(m.w||180)+'" height="'+(m.h||100)+'" rx="14" fill="'+(cols[m.status]||'#ddd')+'" stroke="#bbb" stroke-width="1"/>';svg+='<text x="'+(m.x+12)+'" y="'+(m.y+22)+'" font-family="sans-serif" font-size="14" font-weight="bold" fill="#333">'+t.replace(/</g,'&lt;')+'</text>';});svg+='</svg>';
  var rows='';S.modules.forEach(function(m){var t=(m.title||'').split('\n')[0];rows+='<tr><td style="padding:8px 12px;border:1px solid #ddd"><strong>'+t.replace(/</g,'&lt;')+'</strong></td><td style="padding:8px 12px;border:1px solid #ddd;background:'+(cols[m.status]||'#ddd')+'">'+m.status+'</td></tr>';});
  var legend='<div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:16px;font-size:15px">';[{c:'#F3C2C2',l:'Do zrobienia'},{c:'#F6E7B8',l:'W trakcie'},{c:'#C9D9F2',l:'Gotowe'},{c:'#CFE8D6',l:'Przetestowane'},{c:'#D9D7D2',l:'Nieaktywne'},{c:'#E5D5C0',l:'Do weryfikacji'},{c:'#D5C4E0',l:'Eksperymentalne'},{c:'#FAFAFA',l:'Koncepcyjne'},{c:'#F0A060',l:'Uszkodzone'}].forEach(function(x){legend+='<span style="display:flex;align-items:center;gap:4px"><span style="width:14px;height:14px;border-radius:3px;background:'+x.c+';border:1px solid #ccc"></span>'+x.l+'</span>';});legend+='</div>';
  var html='<!DOCTYPE html><html><head><meta charset="utf-8"><title>'+name+'</title><style>body{font-family:system-ui,sans-serif;padding:30px;color:#333;max-width:1200px;margin:0 auto}h1{font-size:22px}.date{color:#888;font-size:15px;margin-bottom:20px}table{border-collapse:collapse;width:100%;margin-top:20px}th{background:#f5f5f5;padding:10px 12px;border:1px solid #ddd;text-align:left;font-size:15px}@media print{body{padding:0}}</style></head><body><h1>📊 '+name+'</h1><div class="date">'+new Date().toISOString().slice(0,16)+' | Modułów: '+S.modules.length+' | Połączeń: '+S.connections.length+'</div>'+svg+legend+'<table><thead><tr><th>Nazwa</th><th>Status</th></tr></thead><tbody>'+rows+'</tbody></table></body></html>';
  var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([html],{type:'text/html'}));a.download=name.replace(/[^a-z0-9]/gi,'_')+'-graf.html';a.click();
}

// ============ AUTH ============
var AUTH_TOKEN = localStorage.getItem('kiciagraf_token') || '';
var AUTH_LOGIN = localStorage.getItem("kiciagraf_login") || "";
var AUTH_ADMIN = localStorage.getItem('kiciagraf_admin') === '1';

function authHeaders() {
  var h = {'Content-Type':'application/json'};
  if (AUTH_TOKEN) h['Authorization'] = 'Bearer ' + AUTH_TOKEN;
  if (localStorage.getItem("fb_token")) h["X-FB-Token"] = localStorage.getItem("fb_token");
  return h;
}

function showLogin() { document.getElementById('login-box').style.display='flex'; document.getElementById('register-box').style.display='none'; document.getElementById('reset-box').style.display='none'; }
function showRegister() { document.getElementById('login-box').style.display='none'; document.getElementById('register-box').style.display='flex'; document.getElementById('reset-box').style.display='none'; }

async function doLogin() {
  var login = document.getElementById('login-input').value;
  var pass = document.getElementById('pass-input').value;
  try {
    var r = await fetch("/api/auth/login", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({login:login,password:pass,mode:document.getElementById("login-shared")?.checked?"shared":"private"})});
    if (!r.ok) { var e=await r.json(); document.getElementById("login-error").textContent=e.detail; return; }
    var data = await r.json();
    console.log("Login OK:", data);
    AUTH_TOKEN = data.token;
    if (data.fb_token) localStorage.setItem("fb_token", data.fb_token);
    AUTH_LOGIN = data.login || document.getElementById("login-input").value;
    AUTH_ADMIN = data.is_admin;
    localStorage.setItem("kiciagraf_token", AUTH_TOKEN);
    localStorage.setItem("kiciagraf_login", AUTH_LOGIN);
    localStorage.setItem("kiciagraf_admin", AUTH_ADMIN?"1":"0");
    document.getElementById("auth-screen").classList.add("hidden");
    try {
      await loadProjects();
      console.log("Projekty załadowane"); console.log("przed loadFBFiles"); loadFBFiles(); console.log("po loadFBFiles");
    if (document.getElementById("doc-view") && document.getElementById("doc-view").classList.contains("active")) openDoc();
    } catch(e2) { console.error("Błąd loadProjects:", e2); }
  } catch(e) { console.error("Błąd logowania:", e); document.getElementById("login-error").textContent = "Błąd logowania: " + e.message; }
}


async function doReset() {
  var old = document.getElementById('reset-old').value;
  var news = document.getElementById('reset-new').value;
  try {
    var r = await fetch('/api/auth/reset-password', {method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+AUTH_TOKEN},body:JSON.stringify({old_password:old,new_password:news})});
    if (!r.ok) { var e=await r.json(); document.getElementById('reset-error').textContent=e.detail; return; }
    document.getElementById('auth-screen').classList.add('hidden');
    loadProjects();
    loadAll();
  } catch(e) { document.getElementById('reset-error').textContent = 'Błąd'; }
}

async function doRegister() {
  var login = document.getElementById('reg-login').value;
  var pass = document.getElementById('reg-pass').value;
  if (!login || !pass) return;
  try {
    var r = await fetch('/api/auth/register', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:login,password:pass})});
    var data = await r.json();
    document.getElementById('reg-info').textContent = data.message || 'OK';
    setTimeout(showLogin, 2000);
  } catch(e) { document.getElementById('reg-info').textContent = 'Błąd rejestracji'; }
}

// Dodaj token do wszystkich zapytań API
var origFetch = window.fetch;
window.fetch = function(url, opts) {
  opts = opts || {};
  opts.headers = opts.headers || {};
  if (AUTH_TOKEN) opts.headers['Authorization'] = 'Bearer ' + AUTH_TOKEN;
  if (localStorage.getItem("fb_token")) opts.headers["X-FB-Token"] = localStorage.getItem("fb_token");
  return origFetch(url, opts);
};

function openFB() {
  var fbWindow = window.open(window.location.protocol + '//' + window.location.hostname + '', '_blank');
  if (fbWindow) {
    var timer = setInterval(function() {
      if (fbWindow.closed) {
        clearInterval(timer);
        loadFBFiles();
    if (document.getElementById("doc-view") && document.getElementById("doc-view").classList.contains("active")) openDoc();
        loadProjects();
      }
    }, 1000);
  }
}

function exportForAI() {
  const tr = key => typeof window.t === "function" ? window.t(key) : key;
  const project = S.project;

  if (!project || project.format !== "kicia-graf" || project.format_version !== 1) {
    const message = tr("export.invalid_project");
    if (window.showKiciaInfo) window.showKiciaInfo(tr("export.error_title"), message);
    else alert(message);
    return;
  }

  const json = JSON.stringify(project, null, 2);
  const moduleCount = Array.isArray(project.modules) ? project.modules.length : 0;
  const connectionCount = Array.isArray(project.connections) ? project.connections.length : 0;
  const attachmentCount = Array.isArray(project.attachments) ? project.attachments.length : 0;

  function copiedMessage() {
    const message =
      tr("export.copied") + "\n" +
      tr("export.modules") + ": " + moduleCount + "\n" +
      tr("export.connections") + ": " + connectionCount + "\n" +
      tr("export.attachments") + ": " + attachmentCount;
    if (window.showKiciaInfo) window.showKiciaInfo(tr("export.title"), message);
    else alert(message);
  }

  function copyFallback() {
    const ta = document.createElement("textarea");
    ta.value = json;
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();

    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch (_) {}

    document.body.removeChild(ta);

    if (copied) {
      copiedMessage();
    } else {
      console.log("=== Natywny JSON Kicia Graf ===");
      console.log(json);
      const message = tr("export.copy_failed");
      if (window.showKiciaInfo) window.showKiciaInfo(tr("export.error_title"), message);
      else alert(message);
    }
  }

  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(json).then(copiedMessage).catch(copyFallback);
  } else {
    copyFallback();
  }
}
function openAdmin() { exportForAI(); }
function closeAdmin() {}
function logout() {
  localStorage.removeItem("kiciagraf_token");
  localStorage.removeItem("kiciagraf_admin");
  localStorage.removeItem("kiciagraf_login");
  localStorage.removeItem("fb_token");
  location.reload();
}

// ============ UDOSTĘPNIANIE (PRAWY KLIK NA PROJEKT) ============

function toggleShare(pid, uid, share) {
  if (share) {
    var perm = document.getElementById('perm-'+uid)?.value || 'edit';
    fetch('/api/projects/share/'+pid, {method:'POST', headers:authHeaders(), body:JSON.stringify({user_id:uid, can_edit:perm==='edit'})});
  } else {
    fetch('/api/projects/share/'+pid+'/'+uid, {method:'DELETE', headers:authHeaders()});
  }
}

function changePerm(pid, uid, perm) {
  fetch('/api/projects/share/'+pid, {method:'POST', headers:authHeaders(), body:JSON.stringify({user_id:uid, can_edit:perm==='edit'})});
}



window.showAbout = function () {
  const overlay = document.getElementById("about-overlay");
  if (!overlay) {
    console.error("Nie znaleziono okna O programie.");
    return;
  }

  window._kiciaAboutPreviousFocus = document.activeElement;
  overlay.hidden = false;
  if (typeof window.applyTranslations === "function") {
    window.applyTranslations(overlay);
  }

  const closeButton = overlay.querySelector("button");
  if (closeButton) closeButton.focus();
};

window.closeAbout = function () {
  const overlay = document.getElementById("about-overlay");
  if (overlay) overlay.hidden = true;

  const previous = window._kiciaAboutPreviousFocus;
  if (previous && typeof previous.focus === "function") {
    previous.focus();
  }
};

document.addEventListener("keydown", event => {
  const overlay = document.getElementById("about-overlay");
  if (event.key === "Escape" && overlay && !overlay.hidden) {
    event.preventDefault();
    window.closeAbout();
  }
});

document.addEventListener("click", event => {
  if (event.target && event.target.id === "about-overlay") {
    window.closeAbout();
  }
});

function showHelp() {
  let html = `<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kicia Graf Local — Instrukcja</title>
<style>
  * { box-sizing: border-box; }
  body {
    font-family: system-ui, -apple-system, sans-serif;
    max-width: 1000px;
    margin: 0 auto;
    padding: 28px 32px 60px;
    color: #3E3E3A;
    background: #F7F4E1;
    line-height: 1.65;
    font-size: 15px;
  }
  header {
    padding: 24px 28px;
    margin-bottom: 28px;
    color: #3E3E3A;
    background: #E5D5C0;
    border-radius: 12px;
  }
  h1 { margin: 0 0 6px; font-size: 27px; }
  header p { margin: 0; color: #756F61; }
  h2 {
    margin: 34px 0 12px;
    padding-bottom: 7px;
    color: #687B72;
    border-bottom: 1px solid #D8D2BB;
    font-size: 20px;
  }
  h3 { margin: 20px 0 6px; color: #687B72; font-size: 16px; }
  p { margin: 8px 0; }
  li { margin: 6px 0; }
  table {
    width: 100%;
    margin: 12px 0 18px;
    border-collapse: collapse;
    background: #FFFDF2;
  }
  th, td {
    padding: 9px 12px;
    border: 1px solid #D8D2BB;
    text-align: left;
    vertical-align: top;
  }
  th { background: #F6E7B8; color: #3E3E3A; }
  .key {
    display: inline-block;
    padding: 2px 7px;
    border: 1px solid #D8D2BB;
    border-radius: 5px;
    background: #F6E7B8;
    font-weight: 650;
    white-space: nowrap;
  }
  .note {
    margin: 14px 0;
    padding: 12px 16px;
    border-left: 4px solid #B5A47A;
    border-radius: 5px;
    background: #F6E7B8;
  }
  .warning {
    border-left-color: #C77B65;
    background: #F3C2C2;
  }
  footer {
    margin-top: 40px;
    padding-top: 14px;
    border-top: 1px solid #D8D2BB;
    color: #777568;
    font-size: 13px;
  }
  @media (max-width: 650px) {
    body { padding: 16px; }
    header { padding: 20px; }
    th, td { padding: 7px; }
  }
</style>
</head>
<body>

<header>
  <h1>Kicia Graf Local</h1>
  <p>Instrukcja obsługi lokalnej aplikacji do organizowania projektów w postaci grafu modułów.</p>
</header>

<h2>1. Projekty i pliki</h2>
<p>Kicia Graf Local pracuje na jednym aktywnym projekcie. Projekt składa się z modułów, ich hierarchii, połączeń, statusów i dokumentacji.</p>
<table>
  <tr><th>Funkcja</th><th>Działanie</th></tr>
  <tr><td><b>Nowy projekt</b></td><td>Tworzy nowy projekt po podaniu jego nazwy.</td></tr>
  <tr><td><b>Otwórz plik…</b></td><td>Pozwala wskazać istniejący plik projektu.</td></tr>
  <tr><td><b>Zapisz</b></td><td>Zapisuje zmiany w aktualnym pliku. Dla projektu bez ścieżki uruchamia zapis jako.</td></tr>
  <tr><td><b>Zapisz jako…</b></td><td>Pozwala wybrać nazwę i miejsce zapisania projektu.</td></tr>
  <tr><td><b>Folder projektów</b></td><td>Otwiera lokalizację, w której aplikacja przechowuje listę projektów.</td></tr>
  <tr><td><b>Zmień folder…</b></td><td>Pozwala wskazać inny folder projektów.</td></tr>
</table>
<p>Projekty są zapisywane w natywnym formacie plików <b>.kic</b>.</p>
<div class="note warning">
  <b>Niezapisane zmiany:</b> przed utworzeniem nowego projektu lub otwarciem innego aplikacja może zapytać, czy odrzucić niezapisane zmiany. Wybierz anulowanie, jeśli chcesz pozostać przy bieżącym projekcie.
</div>

<h2>2. Praca z grafem</h2>
<p>Graf jest przestrzenią roboczą, w której moduły przedstawiają elementy projektu, a połączenia pokazują relacje między nimi.</p>
<table>
  <tr><th>Akcja</th><th>Efekt</th></tr>
  <tr><td>Kliknięcie lewym przyciskiem modułu</td><td>Zaznacza moduł.</td></tr>
  <tr><td>Przytrzymanie lewego przycisku na module i przeciągnięcie</td><td>Przesuwa moduł. Przeciąganie rozpoczyna się po krótkim przytrzymaniu.</td></tr>
  <tr><td>Prawy przycisk na pustym miejscu grafu</td><td>Tworzy nowy moduł w miejscu kliknięcia.</td></tr>
  <tr><td>Uchwyt zmiany rozmiaru modułu</td><td>Pozwala zmienić rozmiar modułu.</td></tr>
  <tr><td>Kliknięcie kropki przy module</td><td>Rozpoczyna tworzenie połączenia.</td></tr>
  <tr><td>Kliknięcie kropki przy drugim module</td><td>Kończy tworzenie połączenia.</td></tr>
  <tr><td>Kliknięcie strzałki połączenia</td><td>Zmienia kierunek połączenia.</td></tr>
  <tr><td>Prawy przycisk na połączeniu</td><td>Usuwa połączenie.</td></tr>
  <tr><td>Przytrzymanie <span class="key">M</span> i przeciąganie lewym przyciskiem</td><td>Przesuwa cały widok grafu.</td></tr>
</table>
<p>Przybliżanie i oddalanie widoku jest dostępne przez kontrolki zoomu na pasku aplikacji.</p>

<h2>3. Moduły i ich hierarchia</h2>
<p>Moduł reprezentuje pojedynczy element projektu. Może zawierać moduły podrzędne, tworząc strukturę hierarchiczną.</p>
<ul>
  <li>Tytuł i opis modułu można edytować w panelu modułu.</li>
  <li>Pierwsza linia tytułu jest nazwą wyświetlaną w nagłówku modułu i dokumentacji.</li>
  <li>Moduł można usunąć z panelu modułu lub skrótem klawiaturowym.</li>
  <li>Moduł zawierający elementy podrzędne można otworzyć, aby pracować na niższym poziomie struktury.</li>
</ul>
<p>Status modułu określa jego stan pracy:</p>
<table>
  <tr><th>Status</th><th>Znaczenie</th></tr>
  <tr><td>🔴 Czerwony</td><td>Do zrobienia</td></tr>
  <tr><td>🟡 Żółty</td><td>W trakcie</td></tr>
  <tr><td>🔵 Niebieski</td><td>Gotowe</td></tr>
  <tr><td>🟢 Zielony</td><td>Przetestowane</td></tr>
  <tr><td>⚪ Szary</td><td>Nieaktywne</td></tr>
  <tr><td>🟤 Brązowy</td><td>Do weryfikacji</td></tr>
  <tr><td>🟣 Fioletowy</td><td>Eksperymentalne</td></tr>
  <tr><td>⚪ Biały</td><td>Koncepcyjne</td></tr>
  <tr><td>🟠 Pomarańczowy</td><td>Uszkodzone</td></tr>
</table>
<div class="note">
  <b>Status i kolor modułu nadrzędnego:</b>
  jeśli moduł zawiera elementy podrzędne, jego kolor jest wyliczany na podstawie statusów dzieci i dalszych potomków. Nie zmienia to statusu zapisanego bezpośrednio w module — jest to wyłącznie sposób prezentacji postępu w grafie i na tablicy Kanban.
  <ul>
    <li><b>Szary i biały:</b> statusy Nieaktywne i Koncepcyjne są pomijane, jeśli istnieją aktywne statusy. Jeżeli wszystkie elementy są szare lub białe, rodzic będzie biały, gdy występuje choć jeden biały; w przeciwnym razie szary.</li>
    <li><b>Pomarańczowy:</b> wystarczy, że co najmniej jeden aktywny potomek ma status Uszkodzone.</li>
    <li><b>Brązowy:</b> jeśli nie występuje pomarańczowy, pierwszeństwo ma status Do weryfikacji.</li>
    <li><b>Żółty:</b> jeśli nie występują powyższe statusy, pierwszeństwo ma W trakcie. Kolor żółty pojawia się również wtedy, gdy wśród aktywnych potomków występuje Czerwony razem z innym aktywnym statusem.</li>
    <li><b>Fioletowy:</b> jeśli nie zadziałała wcześniejsza reguła, obecność statusu Eksperymentalne daje kolor fioletowy.</li>
    <li><b>Czerwony:</b> gdy wszystkie aktywne elementy mają status Do zrobienia.</li>
    <li><b>Zielony:</b> gdy wszystkie aktywne elementy mają status Przetestowane.</li>
    <li><b>Niebieski:</b> gdy wszystkie aktywne elementy są Gotowe albo gdy występuje przynajmniej jeden niebieski i nie zadziałała wcześniejsza reguła.</li>
    <li><b>Szary:</b> kolor domyślny dla pozostałych kombinacji.</li>
  </ul>
  Reguły są stosowane od góry według podanej kolejności pierwszeństwa. Kolor rodzica uwzględnia również statusy dalszych poziomów hierarchii.
</div>

<h2>4. Dokumentacja modułu</h2>
<p>Dokumentację otwiera się dla zaznaczonego modułu. Zawiera ona opis, dziennik zmian oraz pliki.</p>
<h3>Opis techniczny</h3>
<p>Opis można budować z osobnych wpisów tekstowych. Wpisy można dodawać i usuwać.</p>
<h3>Dziennik zmian</h3>
<p>Służy do zapisywania informacji o wykonanych pracach i zmianach. Nowy wpis otrzymuje datę i godzinę.</p>
<h3>Pliki</h3>
<p>W sekcji plików można przechowywać treści powiązane z modułem, na przykład kod, konfigurację lub skrypty.</p>
<div class="note">
  Zmiany dokumentacji są zapisywane w aktywnym projekcie. Stan zapisu jest sygnalizowany w widoku dokumentacji.
</div>

<h2>5. Tablica Kanban</h2>
<p>Tablica Kanban pokazuje moduły w kolumnach odpowiadających ich statusom.</p>
<ul>
  <li>Otwórz widok przyciskiem <b>Tablica</b>.</li>
  <li>Przeciągaj karty między kolumnami, aby zmieniać status modułów.</li>
  <li>Tablicę można wydrukować lub pobrać zgodnie z dostępnymi kontrolkami.</li>
</ul>

<h2>6. Wyszukiwanie i wygląd</h2>
<ul>
  <li><b>Szukaj</b> — wyszukuje moduły w projekcie.</li>
  <li><b>Etykiety</b> — pokazuje lub ukrywa etykiety na grafie.</li>
  <li><b>Motyw</b> — zmienia sposób wyświetlania grafu.</li>
  <li><b>Czcionka</b> — pozwala dostosować wielkość tekstu.</li>
  <li><b>Przybliż / Oddal</b> — zmienia skalę widoku grafu.</li>
</ul>

<h2>7. Współpraca z AI</h2>
<p>Aplikacja udostępnia funkcje wymiany danych z modelami AI.</p>
<ol>
  <li><b>Dla AI</b> — kopiuje instrukcję opisującą format projektu i zasady przygotowania danych dla Kicia Graf.</li>
  <li><b>JSON dla AI</b> — eksportuje dane aktualnego projektu, które można przekazać modelowi do analizy lub rozbudowy.</li>
  <li><b>Wczytaj JSON od AI</b> — pozwala wkleić JSON przygotowany przez model i sprawdzić go przed utworzeniem projektu.</li>
</ol>
<div class="note warning">
  Import JSON obejmuje walidację i podgląd. Po zatwierdzeniu aplikacja przygotowuje nowy plik projektu. Bieżący projekt nie powinien zostać zastąpiony po cichu — anulowanie lub nieudany zapis pozostawia go bez zmian.
</div>

<h2>8. Skróty klawiaturowe</h2>
<table>
  <tr><th>Skrót</th><th>Działanie</th></tr>
  <tr><td><span class="key">D</span></td><td>Otwiera dokumentację zaznaczonego modułu.</td></tr>
  <tr><td><span class="key">Delete</span></td><td>Usuwa zaznaczony moduł — aplikacja prosi o potwierdzenie.</td></tr>
  <tr><td><span class="key">N</span></td><td>Przechodzi do kolejnego statusu modułu.</td></tr>
  <tr><td><span class="key">Enter</span></td><td>Wchodzi w strukturę zaznaczonego modułu, jeśli ma to zastosowanie.</td></tr>
  <tr><td><span class="key">Escape</span></td><td>Zamyka dokumentację lub wychodzi o poziom wyżej w strukturze.</td></tr>
  <tr><td><span class="key">Ctrl</span> + <span class="key">Z</span> / <span class="key">Cmd</span> + <span class="key">Z</span></td><td>Cofa ostatnią zmianę projektu.</td></tr>
  <tr><td><span class="key">Ctrl</span> + <span class="key">Y</span> / <span class="key">Cmd</span> + <span class="key">Y</span></td><td>Ponawia cofniętą zmianę.</td></tr>
  <tr><td><span class="key">Shift</span> + <span class="key">Ctrl</span> + <span class="key">Z</span> / <span class="key">Shift</span> + <span class="key">Cmd</span> + <span class="key">Z</span></td><td>Ponawia cofniętą zmianę.</td></tr>
</table>
<p>Skróty projektu nie przechwytują standardowej edycji tekstu w polach formularzy.</p>

<h2>9. Ważne informacje</h2>
<ul>
  <li>Kicia Graf Local jest lokalną aplikacją desktopową.</li>
  <li>Projekt i jego dokumentacja są przechowywane w pliku projektu na komputerze.</li>
  <li>Aplikacja nie zapewnia automatycznego backupu ani synchronizacji z usługą zewnętrzną.</li>
  <li>Warto regularnie zapisywać projekt i samodzielnie wykonywać kopie ważnych plików.</li>
  <li>Przed zamknięciem aplikacji upewnij się, że nie ma niezapisanych zmian.</li>
</ul>

<footer>
  Kicia Graf Local — instrukcja wbudowana w aplikację.
</footer>
</body>
</html>`;


  if (typeof window.getLanguage === "function" && window.getLanguage() === "en") {
    const helpTranslations = [
      ['<html lang="pl">', '<html lang="en">'],
      ['Kicia Graf Local — Instrukcja', 'Kicia Graf Local — User Guide'],
      ['Instrukcja obsługi lokalnej aplikacji do organizowania projektów w postaci grafu modułów.', 'User guide for the local application used to organize projects as a graph of modules.'],
      ['1. Projekty i pliki', '1. Projects and files'],
      ['Kicia Graf Local pracuje na jednym aktywnym projekcie. Projekt składa się z modułów, ich hierarchii, połączeń, statusów i dokumentacji.', 'Kicia Graf Local works with one active project at a time. A project consists of modules, their hierarchy, connections, statuses and documentation.'],
      ['Funkcja', 'Function'],
      ['Działanie', 'Description'],
      ['Nowy projekt', 'New project'],
      ['Tworzy nowy projekt po podaniu jego nazwy.', 'Creates a new project after you enter its name.'],
      ['Otwórz plik…', 'Open file…'],
      ['Pozwala wskazać istniejący plik projektu.', 'Lets you select an existing project file.'],
      ['Zapisz', 'Save'],
      ['Zapisuje zmiany w aktualnym pliku. Dla projektu bez ścieżki uruchamia zapis jako.', 'Saves changes to the current file. If the project has no file path yet, the Save As operation is started.'],
      ['Zapisz jako…', 'Save As…'],
      ['Pozwala wybrać nazwę i miejsce zapisania projektu.', 'Lets you choose the project file name and location.'],
      ['Folder projektów', 'Projects folder'],
      ['Otwiera lokalizację, w której aplikacja przechowuje listę projektów.', 'Opens the location where the application stores the project list.'],
      ['Zmień folder…', 'Change folder…'],
      ['Pozwala wskazać inny folder projektów.', 'Lets you select a different projects folder.'],
      ['Projekty są zapisywane w natywnym formacie plików <b>.kic</b>.', 'Projects are saved in the native <b>.kic</b> file format.'],
      ['Niezapisane zmiany:', 'Unsaved changes:'],
      ['przed utworzeniem nowego projektu lub otwarciem innego aplikacja może zapytać, czy odrzucić niezapisane zmiany. Wybierz anulowanie, jeśli chcesz pozostać przy bieżącym projekcie.', 'before creating a new project or opening another one, the application may ask whether you want to discard unsaved changes. Choose Cancel if you want to keep working on the current project.'],
      ['2. Praca z grafem', '2. Working with the graph'],
      ['Graf jest przestrzenią roboczą, w której moduły przedstawiają elementy projektu, a połączenia pokazują relacje między nimi.', 'The graph is the workspace where modules represent project elements and connections show the relationships between them.'],
      ['Akcja', 'Action'],
      ['Efekt', 'Result'],
      ['Kliknięcie lewym przyciskiem modułu', 'Left-click a module'],
      ['Zaznacza moduł.', 'Selects the module.'],
      ['Przytrzymanie lewego przycisku na module i przeciągnięcie', 'Hold the left mouse button on a module and drag'],
      ['Przesuwa moduł. Przeciąganie rozpoczyna się po krótkim przytrzymaniu.', 'Moves the module. Dragging starts after briefly holding the button down.'],
      ['Prawy przycisk na pustym miejscu grafu', 'Right-click an empty area of the graph'],
      ['Tworzy nowy moduł w miejscu kliknięcia.', 'Creates a new module at the clicked location.'],
      ['Uchwyt zmiany rozmiaru modułu', 'Module resize handle'],
      ['Pozwala zmienić rozmiar modułu.', 'Lets you resize the module.'],
      ['Kliknięcie kropki przy module', 'Click the connection dot next to a module'],
      ['Rozpoczyna tworzenie połączenia.', 'Starts creating a connection.'],
      ['Kliknięcie kropki przy drugim module', 'Click the dot next to another module'],
      ['Kończy tworzenie połączenia.', 'Completes the connection.'],
      ['Kliknięcie strzałki połączenia', 'Click a connection arrow'],
      ['Zmienia kierunek połączenia.', 'Changes the connection direction.'],
      ['Prawy przycisk na połączeniu', 'Right-click a connection'],
      ['Usuwa połączenie.', 'Deletes the connection.'],
      ['Przytrzymanie <span class="key">M</span> i przeciąganie lewym przyciskiem', 'Hold <span class="key">M</span> and drag with the left mouse button'],
      ['Przesuwa cały widok grafu.', 'Moves the entire graph view.'],
      ['Przybliżanie i oddalanie widoku jest dostępne przez kontrolki zoomu na pasku aplikacji.', 'You can zoom in and out using the zoom controls on the application toolbar.'],
      ['3. Moduły i ich hierarchia', '3. Modules and their hierarchy'],
      ['Moduł reprezentuje pojedynczy element projektu. Może zawierać moduły podrzędne, tworząc strukturę hierarchiczną.', 'A module represents an individual project element. It can contain child modules, creating a hierarchical structure.'],
      ['Tytuł i opis modułu można edytować w panelu modułu.', 'You can edit the module title and description in the module panel.'],
      ['Pierwsza linia tytułu jest nazwą wyświetlaną w nagłówku modułu i dokumentacji.', 'The first line of the title is the name displayed in the module header and documentation.'],
      ['Moduł można usunąć z panelu modułu lub skrótem klawiaturowym.', 'You can delete a module from the module panel or by using a keyboard shortcut.'],
      ['Moduł zawierający elementy podrzędne można otworzyć, aby pracować na niższym poziomie struktury.', 'You can open a module containing child elements to work at a lower level of the hierarchy.'],
      ['Status modułu określa jego stan pracy:', 'A module status indicates its current work state:'],
      ['Status', 'Status'],
      ['Znaczenie', 'Meaning'],
      ['Czerwony', 'Red'],
      ['Do zrobienia', 'To do'],
      ['Żółty', 'Yellow'],
      ['W trakcie', 'In progress'],
      ['Niebieski', 'Blue'],
      ['Gotowe', 'Ready'],
      ['Zielony', 'Green'],
      ['Przetestowane', 'Tested'],
      ['Szary', 'Gray'],
      ['Nieaktywne', 'Inactive'],
      ['Brązowy', 'Brown'],
      ['Do weryfikacji', 'Needs verification'],
      ['Fioletowy', 'Purple'],
      ['Eksperymentalne', 'Experimental'],
      ['Biały', 'White'],
      ['Koncepcyjne', 'Conceptual'],
      ['Pomarańczowy', 'Orange'],
      ['Uszkodzone', 'Broken'],
      ['Status i kolor modułu nadrzędnego:', 'Parent module status and color:'],
      ['jeśli moduł zawiera elementy podrzędne, jego kolor jest wyliczany na podstawie statusów dzieci i dalszych potomków. Nie zmienia to statusu zapisanego bezpośrednio w module — jest to wyłącznie sposób prezentacji postępu w grafie i na tablicy Kanban.', 'if a module contains child elements, its displayed color is calculated from the statuses of its children and further descendants. This does not change the status stored directly in the module. It is only a way of presenting progress in the graph and on the Kanban board.'],
      ['Szary i biały:', 'Gray and white:'],
      ['statusy Nieaktywne i Koncepcyjne są pomijane, jeśli istnieją aktywne statusy. Jeżeli wszystkie elementy są szare lub białe, rodzic będzie biały, gdy występuje choć jeden biały; w przeciwnym razie szary.', 'Inactive and Conceptual statuses are ignored when active statuses exist. If all elements are gray or white, the parent is white if at least one white element exists; otherwise it is gray.'],
      ['Pomarańczowy:', 'Orange:'],
      ['wystarczy, że co najmniej jeden aktywny potomek ma status Uszkodzone.', 'the parent becomes orange if at least one active descendant has the Broken status.'],
      ['Brązowy:', 'Brown:'],
      ['jeśli nie występuje pomarańczowy, pierwszeństwo ma status Do weryfikacji.', 'if orange does not apply, Needs verification takes priority.'],
      ['Żółty:', 'Yellow:'],
      ['jeśli nie występują powyższe statusy, pierwszeństwo ma W trakcie. Kolor żółty pojawia się również wtedy, gdy wśród aktywnych potomków występuje Czerwony razem z innym aktywnym statusem.', 'if none of the statuses above applies, In progress takes priority. Yellow is also used when an active descendant with the To do status exists together with another active status.'],
      ['Fioletowy:', 'Purple:'],
      ['jeśli nie zadziałała wcześniejsza reguła, obecność statusu Eksperymentalne daje kolor fioletowy.', 'if none of the previous rules applies, the presence of an Experimental status makes the parent purple.'],
      ['Czerwony:', 'Red:'],
      ['gdy wszystkie aktywne elementy mają status Do zrobienia.', 'when all active elements have the To do status.'],
      ['Zielony:', 'Green:'],
      ['gdy wszystkie aktywne elementy mają status Przetestowane.', 'when all active elements have the Tested status.'],
      ['Niebieski:', 'Blue:'],
      ['gdy wszystkie aktywne elementy są Gotowe albo gdy występuje przynajmniej jeden niebieski i nie zadziałała wcześniejsza reguła.', 'when all active elements are Ready, or when at least one blue element exists and no previous rule applies.'],
      ['Szary:', 'Gray:'],
      ['kolor domyślny dla pozostałych kombinacji.', 'the default color for all remaining combinations.'],
      ['Reguły są stosowane od góry według podanej kolejności pierwszeństwa. Kolor rodzica uwzględnia również statusy dalszych poziomów hierarchii.', 'The rules are applied from top to bottom in the priority order shown. The parent color also takes into account statuses at deeper levels of the hierarchy.'],
      ['4. Dokumentacja modułu', '4. Module documentation'],
      ['Dokumentację otwiera się dla zaznaczonego modułu. Zawiera ona opis, dziennik zmian oraz pliki.', 'Documentation is opened for the selected module. It contains a description, a change log and files.'],
      ['Opis techniczny', 'Technical description'],
      ['Opis można budować z osobnych wpisów tekstowych. Wpisy można dodawać i usuwać.', 'The description can be built from separate text entries. Entries can be added and deleted.'],
      ['Dziennik zmian', 'Change log'],
      ['Służy do zapisywania informacji o wykonanych pracach i zmianach. Nowy wpis otrzymuje datę i godzinę.', 'Use it to record completed work and changes. Each new entry receives a date and time.'],
      ['Pliki', 'Files'],
      ['W sekcji plików można przechowywać treści powiązane z modułem, na przykład kod, konfigurację lub skrypty.', 'The Files section can store content related to the module, such as code, configuration files or scripts.'],
      ['Zmiany dokumentacji są zapisywane w aktywnym projekcie. Stan zapisu jest sygnalizowany w widoku dokumentacji.', 'Documentation changes are saved in the active project. The save state is indicated in the documentation view.'],
      ['5. Tablica Kanban', '5. Kanban board'],
      ['Tablica Kanban pokazuje moduły w kolumnach odpowiadających ich statusom.', 'The Kanban board displays modules in columns corresponding to their statuses.'],
      ['Otwórz widok przyciskiem <b>Tablica</b>.', 'Open the view using the <b>Board</b> button.'],
      ['Przeciągaj karty między kolumnami, aby zmieniać status modułów.', 'Drag cards between columns to change module statuses.'],
      ['Tablicę można wydrukować lub pobrać zgodnie z dostępnymi kontrolkami.', 'You can print or export the board using the available controls.'],
      ['6. Wyszukiwanie i wygląd', '6. Search and appearance'],
      ['Szukaj', 'Search'],
      ['wyszukuje moduły w projekcie.', 'searches for modules in the project.'],
      ['Etykiety', 'Labels'],
      ['pokazuje lub ukrywa etykiety na grafie.', 'shows or hides labels on the graph.'],
      ['Motyw', 'Theme'],
      ['zmienia sposób wyświetlania grafu.', 'changes the graph appearance.'],
      ['Czcionka', 'Font size'],
      ['pozwala dostosować wielkość tekstu.', 'lets you adjust the text size.'],
      ['Przybliż / Oddal', 'Zoom in / Zoom out'],
      ['zmienia skalę widoku grafu.', 'changes the graph zoom level.'],
      ['7. Współpraca z AI', '7. Working with AI'],
      ['Aplikacja udostępnia funkcje wymiany danych z modelami AI.', 'The application provides features for exchanging data with AI models.'],
      ['Dla AI', 'AI instructions'],
      ['kopiuje instrukcję opisującą format projektu i zasady przygotowania danych dla Kicia Graf.', 'copies instructions describing the project format and the rules for preparing data for Kicia Graf.'],
      ['JSON dla AI', 'JSON for AI'],
      ['eksportuje dane aktualnego projektu, które można przekazać modelowi do analizy lub rozbudowy.', 'exports the current project data so it can be provided to a model for analysis or further development.'],
      ['Wczytaj JSON od AI', 'Import JSON from AI'],
      ['pozwala wkleić JSON przygotowany przez model i sprawdzić go przed utworzeniem projektu.', 'lets you paste JSON prepared by a model and validate it before creating a project.'],
      ['Import JSON obejmuje walidację i podgląd. Po zatwierdzeniu aplikacja przygotowuje nowy plik projektu. Bieżący projekt nie powinien zostać zastąpiony po cichu — anulowanie lub nieudany zapis pozostawia go bez zmian.', 'JSON import includes validation and a preview. After confirmation, the application prepares a new project file. The current project should not be silently replaced. Cancelling or an unsuccessful save leaves it unchanged.'],
      ['8. Skróty klawiaturowe', '8. Keyboard shortcuts'],
      ['Otwiera dokumentację zaznaczonego modułu.', 'Opens documentation for the selected module.'],
      ['Usuwa zaznaczony moduł — aplikacja prosi o potwierdzenie.', 'Deletes the selected module. The application asks for confirmation.'],
      ['Przechodzi do kolejnego statusu modułu.', 'Moves the module to the next status.'],
      ['Wchodzi w strukturę zaznaczonego modułu, jeśli ma to zastosowanie.', 'Enters the selected module structure, if applicable.'],
      ['Zamyka dokumentację lub wychodzi o poziom wyżej w strukturze.', 'Closes documentation or moves one level up in the hierarchy.'],
      ['Cofa ostatnią zmianę projektu.', 'Undoes the last project change.'],
      ['Ponawia cofniętą zmianę.', 'Redoes the last undone change.'],
      ['Skróty projektu nie przechwytują standardowej edycji tekstu w polach formularzy.', 'Project shortcuts do not intercept standard text editing in form fields.'],
      ['9. Ważne informacje', '9. Important information'],
      ['Kicia Graf Local jest lokalną aplikacją desktopową.', 'Kicia Graf Local is a local desktop application.'],
      ['Projekt i jego dokumentacja są przechowywane w pliku projektu na komputerze.', 'The project and its documentation are stored in the project file on your computer.'],
      ['Aplikacja nie zapewnia automatycznego backupu ani synchronizacji z usługą zewnętrzną.', 'The application does not provide automatic backups or synchronization with an external service.'],
      ['Warto regularnie zapisywać projekt i samodzielnie wykonywać kopie ważnych plików.', 'Save your project regularly and make your own backup copies of important files.'],
      ['Przed zamknięciem aplikacji upewnij się, że nie ma niezapisanych zmian.', 'Before closing the application, make sure there are no unsaved changes.'],
      ['Kicia Graf Local — instrukcja wbudowana w aplikację.', 'Kicia Graf Local — built-in application guide.'],
    ];

    for (const [source, translated] of helpTranslations) {
      html = html.replaceAll(source, translated);
    }
  }

  const overlay = document.getElementById("help-overlay");
  const frame = document.getElementById("help-frame");

  if (!overlay || !frame) {
    alert("Nie można wyświetlić instrukcji.");
    return;
  }

  frame.srcdoc = html;
  overlay.hidden = false;

  const closeButton = overlay.querySelector("button");
  if (closeButton) closeButton.focus();
}

window.closeHelp = function () {
  const overlay = document.getElementById("help-overlay");
  if (overlay) overlay.hidden = true;
};


function copyAIInstruction() {
  const tr = key => typeof window.t === "function" ? window.t(key) : key;
  const instruction = `You are a project designer for the Kicia Graf application. Based on the conversation with the user, prepare a complete project in the NATIVE Kicia Graf JSON format.

OUTPUT:
Return exactly one complete, syntactically valid JSON object. No Markdown, no code fences, no comments, and no text before or after the JSON. Do not generate ZIP files, scripts, or additional downloadable files.

MAIN FORMAT:
{
  "format": "kicia-graf",
  "format_version": 1,
  "project": {
    "id": null,
    "name": "Project name",
    "created_at": "2026-01-01T00:00:00+00:00",
    "updated_at": "2026-01-01T00:00:00+00:00"
  },
  "modules": [],
  "connections": [],
  "attachments": []
}

MODULE FIELDS:
{
  "id": 1,
  "title": "🎯 Module name",
  "description": "Module description",
  "status": "red",
  "x": 100,
  "y": 100,
  "w": 220,
  "h": 130,
  "parent_id": null,
  "notes": "",
  "checklist": [],
  "tags": []
}

RULES:
- Module IDs must be positive, unique integers.
- title, description and notes are text fields.
- status must be one of the allowed codes listed below.
- x and y are numeric coordinates; w and h are positive dimensions.
- checklist and tags must be arrays of strings.
- parent_id must be null or the ID of an existing parent module.

STATUSES:
- red — To do
- yellow — In progress
- blue — Ready
- green — Tested
- gray — Inactive
- brown — Needs verification
- purple — Experimental
- white — Conceptual
- orange — Broken

HIERARCHY:
- Root modules must have parent_id: null.
- A child module must reference its parent ID in parent_id.
- Only one hierarchy level is allowed: parent → child.
- A child must not have children of its own.
- Do not create artificial intermediate levels.
- Represent parent-child relationships exclusively through parent_id.
- Do not replace hierarchy with arrows. Connections represent separate relationships.

CONNECTIONS:
Each connection must have this structure:
{
  "id": 1,
  "from_module": 1,
  "to_module": 2,
  "direction": "A_TO_B"
}

Rules:
- from_module and to_module must reference existing module IDs.
- direction must be one of:
  - A_TO_B — arrow points from from_module to to_module.
  - B_TO_A — arrow points in the opposite direction, from to_module to from_module.
  - BOTH — two opposite arrows, representing bidirectional communication.
- Do not add connections merely because modules are next to each other.
- An arrow must represent an actual flow, dependency or relationship.
- Do not reverse the direction of a flow.
- Connection IDs must be unique.

ATTACHMENTS:
Each attachment must have this structure:
{
  "id": 1,
  "module_id": 1,
  "filename": "README.md",
  "content": "BASE64_ENCODED_CONTENT",
  "encoding": "base64",
  "mime_type": "text/markdown",
  "size": 123
}

Rules:
- Every attachment must reference an existing module.
- content must contain the Base64 encoding of the original file bytes, not plain text.
- encoding must be "base64".
- size must be the number of bytes after Base64 decoding.
- mime_type must identify the file type.
- Never invent attachment contents or fictional files.
- Add attachments only if the user supplied their contents or explicitly requested their generation and you can provide the complete contents.
- If there are no attachments, keep "attachments": [].

LAYOUT:
- Arrange modules logically and clearly.
- Do not overlap module rectangles.
- Leave enough space to read arrows and labels.
- Place related modules near each other.
- Place a parent above its children.
- Do not create unnecessary modules just to fill space.

CONTENT RULES:
- First determine the project's goal, scope and structure from the conversation.
- Modules should represent specific project elements, stages, components or areas.
- Describe responsibilities and dependencies concretely.
- Do not present unapproved features, technologies or requirements as facts.
- Resolve ambiguities by asking the user before generating JSON.
- Do not conceal missing information by inventing data.

VALIDATION BEFORE RESPONDING:
1. format must be "kicia-graf".
2. format_version must be 1.
3. project, modules, connections and attachments must have the correct types.
4. All module IDs must be positive and unique.
5. Every non-null parent_id must reference an existing parent.
6. The hierarchy must not exceed one child level.
7. All connection endpoints must reference existing modules.
8. Connection directions must be valid.
9. Every attachment must reference an existing module.
10. Base64 must be valid and size must match the number of decoded bytes.
11. The JSON must be complete and syntactically valid.

OUTPUT LANGUAGE:
${window.getOutputLanguage()}

All user-facing text in the generated project must be written in the specified output language. This includes the project name, module titles, descriptions, notes, checklist items, tags and other human-readable content.

Keep JSON property names, format identifiers, status codes, enum values and technical constants exactly as defined in this schema. Do not translate or modify them.

Generate the project as one native JSON object compliant with the contract above.`;

  const ta = document.createElement("textarea");
  ta.value = instruction;
  ta.style.position = "fixed";
  ta.style.left = "-9999px";
  document.body.appendChild(ta);
  ta.select();

  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch (_) {}

  document.body.removeChild(ta);

  if (copied) {
    const message = tr("ai_instruction.copied");
    if (window.showKiciaInfo) window.showKiciaInfo(tr("ai_instruction.title"), message);
    else alert(message);
  } else if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(instruction).then(function () {
      const message = tr("ai_instruction.copied");
      if (window.showKiciaInfo) window.showKiciaInfo(tr("ai_instruction.title"), message);
      else alert(message);
    }).catch(function () {
      console.log("Instrukcja dla AI:", instruction);
      const message = tr("ai_instruction.copy_failed");
      if (window.showKiciaInfo) window.showKiciaInfo(tr("ai_instruction.title"), message);
      else alert(message);
    });
  } else {
    console.log("Instrukcja dla AI:", instruction);
    alert(tr("ai_instruction.copy_failed"));
  }
}

// Skrót klawiszowy D = dokumentacja// Skrót klawiszowy D = dokumentacja
document.addEventListener('keydown', function(e) {
  if (e.key === 'd' && S.selected && !e.ctrlKey && !e.altKey && !e.metaKey) {
    var tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    e.preventDefault();
    openDoc();
  }
});

// Skrót Delete = usuń moduł
document.addEventListener('keydown', function(e) {
  if (e.key === 'Delete' && S.selected) {
    var tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    e.preventDefault();
    deleteModule();
  }
});

document.addEventListener('keydown', function(e) {
  if (e.key === 'n' && S.selected && !e.ctrlKey && !e.altKey && !e.metaKey) {
    var tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    e.preventDefault();
    var m = S.modules.find(function(x){return x.id===S.selected});
    if (m) {
      var colors = ['red','yellow','blue','green','gray','brown','purple','white','orange'];
      var idx = colors.indexOf(m.status);
      m.status = colors[(idx + 1) % colors.length];
      saveModule(m);
    }
  }
});

var labelMode = true;
try {
  labelMode = localStorage.getItem('kiciagraf_labels') !== '0';
} catch (_) {}
function updateMenuIcons() {
  var btns = document.querySelectorAll('#dropdown-menu button');
  btns.forEach(function(btn) {
    if (btn.textContent.includes('Etykiety')) {
      btn.textContent = (labelMode ? '✅ ' : '❌ ') + 'Etykiety statusów';
    }
    if (btn.textContent.includes('Ciemny motyw')) {
      if (darkMode) {
      document.body.style.filter = 'brightness(0.80)';
      btn.textContent = '✅ Ciemny motyw';
    } else {
      document.body.style.filter = 'none';
      btn.textContent = '❌ Ciemny motyw';
    }
    }
  });
}


function toggleLabels() {
  labelMode = !labelMode;
  try {
    localStorage.setItem('kiciagraf_labels', labelMode ? '1' : '0');
  } catch (_) {}
  renderCanvas();
}
var currentParent = null;
var currentParentTitle = 'Moduł';
var kanbanParentTitle = null;
var darkMode = false;
function toggleDarkMode() {
  darkMode = !darkMode;
  if (darkMode) {
    document.body.style.filter = 'brightness(0.80)';
  } else {
    document.body.style.filter = 'none';
  }
  updateMenuIcons();
}
function enterModule(id) {
  if (currentParent) return;
  var m = S.modules.find(function(x){return x.id===id});
  currentParentTitle = m ? m.title.split('\n')[0] : 'Moduł';
  kanbanParentTitle = currentParentTitle;
  currentParent = id;
  S.selected = null;
  loadAll();
  updateBreadcrumb();
}
function leaveModule() {
  currentParent = null;
  currentParentTitle = 'Moduł';
  kanbanParentTitle = null;
  S.selected = null;
  loadAll();
  updateBreadcrumb();
}
function updateBreadcrumb() {
  var bc = document.getElementById('breadcrumb');
  if (!bc) return;
  if (currentParent) {
    var m = S.modules.find(function(x){return x.id===currentParent});
    var proj = S.projects.find(function(p){return p.id===S.pid}); bc.innerHTML = '📁 <a href="#" onclick="leaveModule()">'+(proj?proj.name:'Projekt')+'</a> › ' + currentParentTitle;
    bc.style.display = 'block';
  } else { bc.style.display = 'none'; }
}

var _loadAll = loadAll;
loadAll = async function() {
  if (!S.pid) return;
  if (currentParent) {
    S.modules = await (await fetch('/api/modules/'+currentParent+'/children')).json();
  } else {
    S.modules = await api.get('/api/projects/'+S.pid+'/modules');
  }
  S.connections = await api.get('/api/projects/'+S.pid+'/connections');
  renderCanvas();
  updateBreadcrumb();
  loadProjectTree();
  loadProjectTree();
};

document.getElementById('canvas').oncontextmenu = function(e) {
  e.preventDefault();
  // Blokada przed szybkim wielokrotnym kliknięciem (1 sekunda)
  if (S.contextMenuLock) return false;
  S.contextMenuLock = true;
  setTimeout(function() { S.contextMenuLock = false; }, 1000);

  var cv = document.getElementById('canvas'), r = cv.getBoundingClientRect();
  var x = (e.clientX - r.left + cv.scrollLeft) / S.zoom;
  var y = (e.clientY - r.top + cv.scrollTop) / S.zoom;
  if (currentParent) {
    fetch('/api/modules/'+currentParent+'/children', {method:'POST',headers:authHeaders(),body:JSON.stringify({title:window.t('module.default_name'),x:x,y:y})})
      .then(function(r){return r.json();}).then(function(m){S.selected=m.id;loadAll();});
  } else {
    api.post('/api/projects/'+S.pid+'/modules', {title:window.t('module.default_name'),x:x,y:y}).then(function(m){S.selected=m.id;loadAll();});
  }
  return false;
};

document.addEventListener('keydown', function(e) {
  if (e.key === "Enter" && S.selected && !currentParent && document.activeElement.tagName !== "TEXTAREA" && document.activeElement.tagName !== "INPUT") { e.preventDefault(); enterModule(S.selected); }
  if (e.key === 'Escape' && currentParent) { e.preventDefault(); leaveModule(); }
});

function toggleMenu() {
  var menu = document.getElementById('dropdown-menu');
  menu.style.display = menu.style.display === 'none' ? 'block' : 'none';
}
// Kliknięcie poza menu zamyka
document.addEventListener('click', function(e) {
  var menu = document.getElementById('dropdown-menu');
  if (menu && !e.target.closest('.dropdown')) {
    menu.style.display = 'none';
  }
});

// M + przeciąganie = przewijanie mapy
var mapDragActive = false;
document.addEventListener('keydown', function(e) {
  if (e.key === 'm' && !e.ctrlKey && !e.altKey) {
    var tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    mapDragActive = true;
    document.getElementById('canvas-wrap').style.cursor = 'grab';
    document.querySelectorAll('.module, .conn-btn, .dot').forEach(function(el){el.style.pointerEvents='none';});
  }
});
document.addEventListener('keyup', function(e) {
  if (e.key === 'm') {
    mapDragActive = false;
    document.getElementById('canvas-wrap').style.cursor = '';
    document.querySelectorAll('.module, .conn-btn, .dot').forEach(function(el){el.style.pointerEvents='auto';});
  }
});
document.getElementById('canvas-wrap').addEventListener('mousedown', function(e) {
  if (mapDragActive) {
    e.preventDefault();
    var wrap = document.getElementById('canvas-wrap');
    var startX = e.clientX + wrap.scrollLeft;
    var startY = e.clientY + wrap.scrollTop;
    
    function move(ev) {
      wrap.scrollTo(startX - ev.clientX, startY - ev.clientY);
    }
    function up() {
      document.removeEventListener('mousemove', move);
      document.removeEventListener('mouseup', up);
    }
    document.addEventListener('mousemove', move);
    document.addEventListener('mouseup', up);
  }


});

async function loadProjectTree() {
  if (!S.pid) return;
  var mods = await api.get('/api/projects/'+S.pid+'/modules');
  var tree = [];
  
  for (var m of mods) {
    var node = {id: m.id, title: (m.title||'').split('\n')[0], status: m.status, children: []};
    try {
      var children = await (await fetch('/api/modules/'+m.id+'/children')).json();
      for (var c of children) {
        node.children.push({id: c.id, title: (c.title||'').split('\n')[0], status: c.status, parent_id: c.parent_id || node.id});
      }
    } catch(e) {}
    tree.push(node);
  }
  
  var container = document.getElementById('project-tree');
  if (!container) return;
  var html = '';
  for (var node of tree) {
    html += '<div style="padding:5px 8px;cursor:pointer;font-size:15px;border-radius:4px;'+(S.selected===node.id?'background:#C9D9F2;font-weight:500':'')+'" onclick="if(currentParent){leaveModule();}else{selectModule('+node.id+');}" id="tree-'+node.id+'">';
    html += '📄 ' + node.title + ' <span style="font-size:10px;color:var(--text2)">[' + node.status + ']</span>';
    if (node.children.length > 0) {
      for (var c of node.children) {
        html += '<div style="margin-left:14px;padding:3px 6px;cursor:pointer;font-size:15px;'+(S.selected===c.id?'background:#C9D9F2;font-weight:500':'')+'" onclick="event.stopPropagation();if(currentParent!='+node.id+'){enterModule('+node.id+');setTimeout(function(){S.selected='+c.id+';loadAll();},400);}else{selectModule('+c.id+');}" id="tree-'+c.id+'">';
        html += '└ ' + c.title + ' <span style="font-size:9px;color:var(--text2)">[' + c.status + ']</span>';
        html += '</div>';
      }
    }
    html += '</div>';
  }
  container.innerHTML = html;
}

function toggleProjectTree() {
  var tree = document.getElementById('project-tree');
  tree.style.display = tree.style.display === 'none' ? 'block' : 'none';
}

// Aktualizuj nazwę aktywnego projektu
var _origSelectProject = selectProject;
selectProject = async function(id) {
  await _origSelectProject(id);
  var p = S.projects.find(function(x){return x.id===id});
  var nameEl = document.getElementById('active-project-name');
  if (nameEl && p) nameEl.textContent = '📁 ' + p.name;
};

// ============ FOLDERY v2 ============
var currentFolderId = null;


function closeFolders() {
  var modal = document.getElementById('folder-modal');
  if (modal) modal.style.display = 'none';
}

async function refreshFolderTree() {
  var folders = await (await fetch('/api/folders', {headers: authHeaders()})).json();
  try {
    var allProjects = await (await fetch('/api/projects?folder_id=all', {headers: authHeaders()})).json();
    for (var f of folders) {
      f.project_count = allProjects.filter(function(p){return p.folder_id === f.id}).length;
    }
  } catch(e) {}
  var tree = document.getElementById('folder-tree');
  tree.innerHTML = buildFolderTree(folders, null, 0);
}

var expandedFolders = {};
function buildFolderTree(folders, parentId, depth) {
  var children = folders.filter(function(f){return f.parent_id === parentId});
  if (!children.length) return '';
  var html = '';
  for (var f of children) {
    var hasChildren = folders.some(function(x){return x.parent_id === f.id});
    var isSelected = currentFolderId == f.id;
    var isExpanded = expandedFolders[f.id] !== false; // domyślnie rozwinięte
    var indent = depth * 20;
    html += '<div style="margin-left:'+indent+'px;padding:6px 0;display:flex;align-items:center;gap:8px">';
    if (hasChildren) {
      html += '<span onclick="toggleFolderExpand('+f.id+')" style="cursor:pointer;font-size:15px;width:16px">'+(isExpanded?'▼':'▶')+'</span>';
    } else {
      html += '<span style="width:16px"></span>';
    }
    html += '<span onclick="clickFolder('+f.id+')" style="cursor:pointer;flex:1;padding:6px 12px;border-radius:8px;font-size:16px;'+(isSelected?'background:#C9D9F2;font-weight:500':'')+'">📁 ' + f.name + ' <span style="font-size:11px;color:var(--text2);margin-left:4px">(' + (f.project_count || 0) + ')</span></span>';
    html += '<button onclick="event.stopPropagation();renameFolder('+f.id+')" style="border:none;background:#F6E7B8;cursor:pointer;font-size:16px;padding:2px 6px;border-radius:4px" title="Zmień nazwę">✏</button>';
    html += '<button onclick="event.stopPropagation();addSubFolder('+f.id+')" style="border:none;background:#C9D9F2;cursor:pointer;font-size:16px;padding:2px 6px;border-radius:4px" title="Dodaj podfolder">📁+</button>';
    if (!hasChildren) {
      html += '<button onclick="event.stopPropagation();loadFolder('+f.id+')" style="border:none;background:#CFE8D6;cursor:pointer;font-size:16px;padding:2px 6px;border-radius:4px" title="Załaduj projekty">📥</button>';
    }
    html += '<button onclick="event.stopPropagation();toggleFolderPublic('+f.id+')" style="border:none;background:'+(f.public?'#CFE8D6':'#f0f0f0')+';cursor:pointer;font-size:15px;padding:2px 6px;border-radius:4px" title="'+(f.public?'Publiczny':'Prywatny')+'">'+(f.public?'🌐':'🔒')+'</button>';
    html += '</div>';
    if (hasChildren && isExpanded) { html += buildFolderTree(folders, f.id, depth + 1); } else if (hasChildren) { html += '<div style="margin-left:'+(indent+20)+'px;font-size:15px;color:var(--text2);padding:2px">...</div>'; }
  }
  return html;
}

var folderClickTimers = {};
function toggleFolderExpand(id) {
  expandedFolders[id] = expandedFolders[id] === false ? true : false;
  refreshFolderTree();
}

async function clickFolder(id) {
  var folders = await (await fetch('/api/folders', {headers: authHeaders()})).json();
  var hasChildren = folders.some(function(f){return f.parent_id === id});
  
  if (hasChildren) {
    // Folder z dziećmi - rozwiń/zwiń
    var el = document.getElementById('folder-'+id);
    if (el) {
      el.style.display = el.style.display === 'none' ? 'block' : 'none';
    }
    currentFolderId = id;
    refreshFolderTree();
  } else {
    // Folder końcowy (wnuk) - dwuklik ładuje, pojedyńczy klk zaznacza
    if (folderClickTimers[id]) {
      // Dwuklik!
      clearTimeout(folderClickTimers[id]);
      delete folderClickTimers[id];
      loadFolder(id);
    } else {
      // Pojedynczy klik - zaznacz
      currentFolderId = id;
      folderClickTimers[id] = setTimeout(function(){
        delete folderClickTimers[id];
      }, 350);
      refreshFolderTree();
    }
  }
}

async function loadFolder(id) {
  currentFolderId = id;
  localStorage.setItem('kicia_folder', id);
  closeFolders();
  await loadProjects();
  updateFolderPath();
}

async function addSubFolder(parentId) {
  var name = prompt('Nazwa folderu:');
  if (!name) return;
  await fetch('/api/folders', {method:'POST', headers:authHeaders(), body:JSON.stringify({name:name, parent_id:parentId})});
  refreshFolderTree();
}


async function renameFolder(id) {
  var folders = await (await fetch('/api/folders', {headers: authHeaders()})).json();
  var f = folders.find(function(x){return x.id === id});
  if (!f) return;
  var name = prompt('Nowa nazwa:', f.name);
  if (!name) return;
  await fetch('/api/folders/'+id, {method:'PUT', headers:authHeaders(), body:JSON.stringify({name:name})});
  refreshFolderTree();
}

async function toggleFolderPublic(id) {
  var res = await fetch('/api/folders/'+id+'/toggle-public', {method:'PUT', headers:authHeaders()});
  var data = await res.json();
  refreshFolderTree();
}

async function deleteFolderItem(id) {
  if (!confirm('Usunąć folder? Projekty zostaną przeniesione do głównego.')) return;
  await fetch('/api/folders/'+id, {method:'DELETE', headers:authHeaders()});
  if (currentFolderId == id) { currentFolderId = null; localStorage.removeItem('kicia_folder'); }
  refreshFolderTree();
}

async function updateFolderPath() {
  var el = document.getElementById("folder-path-header");
  if (!el) return;
  if (!AUTH_TOKEN || !currentFolderId) { el.textContent = "Projekty"; return; }
  var res = await fetch("/api/folders", {headers: authHeaders()});
  if (!res.ok) return;
  var folders = await res.json();
  var path = [];
  var current = folders.find(function(f){return f.id == currentFolderId});
  while (current) {
    path.unshift(current.name);
    current = folders.find(function(f){return f.id === current.parent_id});
  }
  el.textContent = path.join(" > ");
}
  if (currentFolderId) {
    loadFolder(currentFolderId);
  } else {
    closeFolders();
  }

// Nadpisz loadProjects - filtruj po folderze

// usuniete

// Wywołaj updateFolderPath przy starcie
setTimeout(updateFolderPath, 1000);


// Nadpisz toggleSidebar dla prawego
var _origToggleSidebar = toggleSidebar;
toggleSidebar = function() {
  _origToggleSidebar();
  var sb = document.getElementById('sidebar');
  var arrow = document.getElementById('right-arrow');
  if (arrow) {
    arrow.textContent = sb.classList.contains('collapsed') ? '◀' : '▶';
  }
};


function resetMinimap() {
  localStorage.removeItem('mm_right');
  localStorage.removeItem('mm_bottom');
  var mm = document.getElementById('minimap');
  var toggle = document.getElementById('minimap-toggle');
  if (mm) {
    mm.style.right = '400px';
    mm.style.bottom = '16px';
  }
  if (toggle) {
    toggle.style.right = '400px';
    toggle.style.bottom = '16px';
  }
}


// ============ IMPORT JSON OD AI ============
(function () {
  "use strict";

  let checkedJson = null;
  let checkedProject = null;
  let checkedWarnings = [];

  const byId = id => document.getElementById(id);

  function invalidatePreview() {
    checkedJson = null;
    checkedProject = null;
    checkedWarnings = [];

    const confirmButton = byId("ai-import-confirm");
    if (confirmButton) confirmButton.disabled = true;

    const report = byId("ai-import-report");
    if (report) {
      report.hidden = true;
      report.className = "ai-import-report";
      report.replaceChildren();
    }
  }

  function showReport(type, heading, details = []) {
    const report = byId("ai-import-report");
    if (!report) return;

    report.replaceChildren();
    report.className = "ai-import-report ai-import-" + type;
    report.hidden = false;

    const title = document.createElement("strong");
    title.textContent = heading;
    report.appendChild(title);

    if (details.length) {
      const list = document.createElement("ul");

      details.forEach(item => {
        const li = document.createElement("li");
        li.textContent = String(item);
        list.appendChild(li);
      });

      report.appendChild(list);
    }
  }

  function getApi() {
    return window.pywebview && window.pywebview.api
      ? window.pywebview.api
      : null;
  }

  window.openAIImport = function () {
    const overlay = byId("ai-import-overlay");
    const textarea = byId("ai-import-json");

    if (!overlay || !textarea) {
      alert("Nie znaleziono okna importu JSON.");
      return;
    }

    textarea.value = "";
    invalidatePreview();
    overlay.hidden = false;
    textarea.focus();
  };

  window.closeAIImport = function () {
    const overlay = byId("ai-import-overlay");
    if (overlay) overlay.hidden = true;
    invalidatePreview();
  };

  window.previewAIImport = async function () {
    const textarea = byId("ai-import-json");
    const button = byId("ai-import-preview");
    const rawJson = textarea ? textarea.value.trim() : "";

    invalidatePreview();

    if (!rawJson) {
      showReport("error", "Wklej JSON projektu.");
      return;
    }

    const api = getApi();
    if (!api || typeof api.preview_ai_import !== "function") {
      showReport("error", "Brak połączenia z lokalnym API Kicia Graf.");
      return;
    }

    if (button) button.disabled = true;

    try {
      const result = await api.preview_ai_import(rawJson);

      if (!result || result.ok !== true || !result.project) {
        showReport("error", "Nie można zaimportować projektu.", [
          result && result.error
            ? result.error
            : "Nieznany błąd walidacji."
        ]);
        return;
      }

      checkedJson = rawJson;
      checkedProject = result.project;
      checkedWarnings = Array.isArray(result.warnings)
        ? result.warnings
        : [];

      const project = result.project;
      const metadata = project.project || {};
      const modules = Array.isArray(project.modules) ? project.modules.length : 0;
      const connections = Array.isArray(project.connections) ? project.connections.length : 0;
      const attachments = Array.isArray(project.attachments) ? project.attachments.length : 0;

      const summary = [
        "Projekt: " + (metadata.name || "Nowy projekt"),
        "Moduły: " + modules,
        "Połączenia: " + connections,
        "Załączniki: " + attachments
      ];

      showReport(
        checkedWarnings.length ? "warning" : "success",
        checkedWarnings.length
          ? "JSON poprawny — wykryto ostrzeżenia."
          : "JSON poprawny. Projekt gotowy do utworzenia.",
        summary.concat(checkedWarnings)
      );

      const confirmButton = byId("ai-import-confirm");
      if (confirmButton) confirmButton.disabled = false;

    } catch (error) {
      console.error("Błąd podglądu importu AI:", error);
      showReport("error", "Nie udało się sprawdzić JSON.", [
        error && error.message ? error.message : String(error)
      ]);
    } finally {
      if (button) button.disabled = false;
    }
  };

  window.confirmAIImport = async function () {
    const textarea = byId("ai-import-json");
    const button = byId("ai-import-confirm");
    const rawJson = textarea ? textarea.value.trim() : "";

    if (!checkedProject || checkedJson !== rawJson) {
      invalidatePreview();
      showReport("error", "Najpierw sprawdź aktualną treść JSON.");
      return;
    }

    const api = getApi();
    if (!api || typeof api.save_ai_import_dialog !== "function") {
      showReport("error", "Brak funkcji zapisu importu w lokalnym API.");
      return;
    }

    const desktop = window.KiciaDesktop;
    if (!desktop || typeof desktop.syncProjectSession !== "function") {
      showReport("error", "Nie jest dostępny mechanizm synchronizacji projektu.");
      return;
    }

    if (!window.confirm(
      "Projekt z JSON zostanie zapisany jako nowy plik Kicia Graf (.kic).\n\n" +
      "Wybierzesz lokalizację i nazwę pliku w oknie zapisu.\n\n" +
      "Czy kontynuować?"
    )) return;

    if (button) button.disabled = true;

    try {
      let result = await api.save_ai_import_dialog(checkedProject, false);

      if (result && result.ok !== true &&
          String(result.error || "").toLowerCase().includes("niezapisane zmiany")) {
        const discard = window.confirm(
          "Bieżący projekt zawiera niezapisane zmiany.\n\n" +
          "Czy odrzucić je po zapisaniu projektu z AI?"
        );

        if (!discard) return;

        result = await api.save_ai_import_dialog(checkedProject, true);
      }

      if (!result || result.ok !== true) {
        showReport("error", "Nie udało się zapisać projektu.", [
          result && result.error ? result.error : "Nieznany błąd zapisu."
        ]);
        return;
      }

      if (result.cancelled) {
        showReport("warning", "Zapis anulowany. Bieżący projekt nie został zmieniony.");
        return;
      }

      if (!result.session) {
        showReport("error", "Plik został zapisany, ale API nie zwróciło sesji projektu.");
        return;
      }

      desktop.syncProjectSession(result.session);

      if (typeof desktop.refreshProjectFiles === "function") {
        await desktop.refreshProjectFiles();
      }

      const warnings = Array.isArray(result.warnings)
        ? result.warnings
        : checkedWarnings;

      const projectName =
        result.session.project &&
        result.session.project.project &&
        result.session.project.project.name
          ? result.session.project.project.name
          : "Nowy projekt";

      const savedPath = result.path || result.session.path || "";

      byId("ai-import-overlay").hidden = true;
      invalidatePreview();

      alert(
        "Zapisano i otwarto projekt: " + projectName +
        (savedPath ? "\n\nPlik: " + savedPath : "") +
        (warnings.length
          ? "\n\nOstrzeżenia:\n" + warnings.join("\n")
          : "")
      );

    } catch (error) {
      console.error("Błąd zapisu importu JSON AI:", error);
      showReport("error", "Nie udało się zapisać projektu.", [
        error && error.message ? error.message : String(error)
      ]);
    } finally {
      if (button) button.disabled = false;
    }
  };

  const textarea = byId("ai-import-json");
  if (textarea) {
    textarea.addEventListener("input", invalidatePreview);
  }

  const overlay = byId("ai-import-overlay");
  if (overlay) {
    overlay.addEventListener("click", event => {
      if (event.target === overlay) window.closeAIImport();
    });
  }
})();
