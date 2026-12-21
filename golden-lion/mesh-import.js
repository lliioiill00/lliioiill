function installMeshImporter(faces) {
  const panel=document.createElement('section');
  panel.id='mesh-import-panel';
  panel.style.cssText='position:fixed;top:76px;right:24px;z-index:5;width:290px;padding:15px;background:#191a15f5;border:1px solid #79613a;color:#eee0c1;box-shadow:0 8px 26px #0008;font:12px/1.5 sans-serif;display:none;border-radius:5px';
  panel.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:16px">메시 임포트</b><button id="mi-close" class="btn">닫기</button></div><p style="color:#c3b38f">FBX 또는 OBJ를 원래 월드 위치에 배치합니다.</p><label>단위 <select id="mi-unit"><option value="auto">파일 기준 (OBJ는 cm)</option><option value="0.001">mm</option><option value="0.01">cm</option><option value="1">m</option><option value="0.0254">inch</option><option value="0.3048">ft</option><option value="raw">좌표값 1:1</option></select></label><br><label>상향 축 <select id="mi-axis"><option value="auto">파일 기준 (OBJ는 Z)</option><option value="z">Z 위쪽</option><option value="y">Y 위쪽</option><option value="x">X 위쪽</option></select></label><p><button id="mi-pick" class="btn">파일 선택</button><input id="mi-file" type="file" accept=".fbx,.obj" multiple hidden></p><div id="mi-status" role="status" style="color:#dfbd78"></div><div id="mi-list" style="max-height:180px;overflow:auto"></div>';
  const trigger=document.createElement('button');
  trigger.className='btn';trigger.textContent='메시 임포트';trigger.style.cssText='pointer-events:auto';
  (document.querySelector('.actions')||document.body).prepend(trigger);document.body.append(panel);
  const q=id=>panel.querySelector('#'+id), status=t=>q('mi-status').textContent=t;
  trigger.onclick=()=>panel.style.display=panel.style.display==='none'?'block':'none';
  q('mi-close').onclick=()=>panel.style.display='none';
  q('mi-pick').onclick=()=>q('mi-file').click();
  let items=[], db=null, counter=0;
  const openDb=()=>new Promise(resolve=>{
    try { const req=indexedDB.open('golden-lion-meshes:'+location.pathname,1);
      req.onupgradeneeded=()=>req.result.createObjectStore('meshes',{keyPath:'id'});
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>resolve(null);
    } catch {resolve(null)}
  });
  function save(item,remove=false) {
    return new Promise(resolve=>{
      if(!db){resolve(false);return}
      try {const tx=db.transaction('meshes','readwrite'),store=tx.objectStore('meshes');
        if(remove)store.delete(item.id);else store.put(item);
        tx.oncomplete=()=>resolve(true);tx.onerror=()=>resolve(false);tx.onabort=()=>resolve(false);
      }catch{resolve(false)}
    });
  }
  function attach(item) {
    items.push(item);
    for(const tri of item.triangles) {
      const p=tri.map(i=>item.vertices[i]);
      faces.push({p,c:shade(p),importId:item.id});
    }
  }
  function shade(p) {
    const a=p[1].map((v,i)=>v-p[0][i]),b=p[2].map((v,i)=>v-p[0][i]);
    const n=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const len=Math.hypot(...n)||1,light=.64+.32*Math.abs((n[0]*.35+n[1]*.86+n[2]*.36)/len);
    return '#'+[150,119,78].map(v=>Math.round(v*light).toString(16).padStart(2,'0')).join('');
  }
  function renderList() {
    const list=q('mi-list');list.replaceChildren();
    for(const item of items) {
      const row=document.createElement('div');row.style.cssText='display:flex;justify-content:space-between;gap:8px;align-items:center;border-top:1px solid #53472e;padding:6px 0';
      const name=document.createElement('span');name.textContent=item.name;name.style.overflowWrap='anywhere';
      const del=document.createElement('button');del.className='btn';del.textContent='삭제';
      del.onclick=async()=>{for(let i=faces.length-1;i>=0;i--)if(faces[i].importId===item.id)faces.splice(i,1);
        items=items.filter(x=>x.id!==item.id);await save(item,true);renderList();status('메시를 삭제했습니다.')};
      row.append(name,del);list.append(row);
    }
  }
  function fbxSettings(buf) {
    const u=new Uint8Array(buf),v=new DataView(buf),head=new TextDecoder().decode(u.slice(0,23)),settings={};
    if(!head.startsWith('Kaydara FBX Binary')) {
      const text=new TextDecoder().decode(u);
      for(const key of ['UpAxis','UpAxisSign','CoordAxis','CoordAxisSign','FrontAxis','FrontAxisSign','UnitScaleFactor']) {
        const m=text.match(new RegExp('P:\\s*"'+key+'"[^\\r\\n]*'));
        if(m){const n=m[0].split(',').at(-1).trim();if(Number.isFinite(+n))settings[key]=+n}
      }
      return settings;
    }
    const wide=v.getUint32(23,true)>=7500,sz=wide?8:4,hs=sz*3+1;
    const num=o=>wide?Number(v.getBigUint64(o,true)):v.getUint32(o,true);
    const dec=new TextDecoder();
    function prop(o) {
      const t=String.fromCharCode(u[o++]);
      if(t==='S'||t==='R'){const l=v.getUint32(o,true);o+=4;return [t==='S'?dec.decode(u.slice(o,o+l)):null,o+l]}
      const sizes={Y:2,C:1,I:4,F:4,D:8,L:8};
      if(sizes[t]) {let val=t==='Y'?v.getInt16(o,true):t==='C'?u[o]:t==='I'?v.getInt32(o,true):t==='F'?v.getFloat32(o,true):t==='D'?v.getFloat64(o,true):Number(v.getBigInt64(o,true));return [val,o+sizes[t]]}
      if('fdlibc'.includes(t)){const l=v.getUint32(o+8,true);return [null,o+12+l]}
      throw Error('FBX 속성을 읽을 수 없습니다.');
    }
    function scan(start,limit,depth) {
      let o=start;
      while(o+hs<=limit && o+hs<=u.length) {
        const end=num(o),count=num(o+sz),plen=num(o+sz*2),nl=u[o+sz*3];
        if(!end||end>u.length||end<=o||o+hs+nl+plen>end)break;
        const name=dec.decode(u.slice(o+hs,o+hs+nl)),ps=o+hs+nl;
        if(depth===0 && name==='GlobalSettings')scan(ps+plen,end,1);
        else if(depth===1 && name==='Properties70')scan(ps+plen,end,2);
        else if(depth===2 && name==='P') {
          let at=ps,vals=[];for(let j=0;j<count;j++){const [value,next]=prop(at);vals.push(value);at=next}
          if(typeof vals[0]==='string')settings[vals[0]]=vals.at(-1);
        }
        o=end;
      }
    }
    scan(27,u.length,0);return settings;
  }
  function triangulate(ids,vertices) {
    if(ids.length<3)return [];
    if(ids.length===3)return [ids];
    // Project to the dominant plane and clip ears for concave OBJ faces.
    const normal=[0,0,0];
    for(let i=0;i<ids.length;i++){const a=vertices[ids[i]],b=vertices[ids[(i+1)%ids.length]];
      normal[0]+=(a[1]-b[1])*(a[2]+b[2]);normal[1]+=(a[2]-b[2])*(a[0]+b[0]);normal[2]+=(a[0]-b[0])*(a[1]+b[1]);}
    const drop=normal.map(Math.abs).indexOf(Math.max(...normal.map(Math.abs))),axes=[0,1,2].filter(x=>x!==drop);
    const pts=ids.map(i=>axes.map(k=>vertices[i][k]));
    const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    let area=0;for(let i=0;i<pts.length;i++)area+=pts[i][0]*pts[(i+1)%pts.length][1]-pts[(i+1)%pts.length][0]*pts[i][1];
    const sign=area>=0?1:-1,rem=ids.map((_,i)=>i),out=[];
    while(rem.length>3) {
      let found=false;
      for(let k=0;k<rem.length;k++) {
        const a=rem[(k+rem.length-1)%rem.length],b=rem[k],c=rem[(k+1)%rem.length];
        if(sign*cross(pts[a],pts[b],pts[c])<=1e-10)continue;
        if(rem.some(j=>j!==a&&j!==b&&j!==c&&sign*cross(pts[a],pts[b],pts[j])>=-1e-10&&sign*cross(pts[b],pts[c],pts[j])>=-1e-10&&sign*cross(pts[c],pts[a],pts[j])>=-1e-10))continue;
        out.push([ids[a],ids[b],ids[c]]);rem.splice(k,1);found=true;break;
      }
      if(!found)throw Error('면을 삼각형으로 변환할 수 없습니다. Max에서 삼각형으로 내보내세요.');
    }
    out.push(rem.map(i=>ids[i]));return out;
  }
  function convert(p,settings,isFbx) {
    const unit=q('mi-unit').value,axis=q('mi-axis').value;
    const scale=unit==='raw'?1:unit==='auto'?(isFbx?(Number(settings.UnitScaleFactor)||1)/100:.01):Number(unit);
    const up=axis==='auto'?(isFbx?Number(settings.UpAxis??2):2):({x:0,y:1,z:2})[axis];
    const upSign=axis==='auto'&&isFbx?Number(settings.UpAxisSign??1):1;
    let out;
    const coord=Number(settings.CoordAxis),front=Number(settings.FrontAxis);
    if(axis==='auto'&&isFbx&&[coord,up,front].every(n=>Number.isInteger(n)&&n>=0&&n<=2)&&new Set([coord,up,front]).size===3) {
      out=[p[coord]*Number(settings.CoordAxisSign??1),p[up]*upSign,-p[front]*Number(settings.FrontAxisSign??1)];
    } else if(up===2)out=[p[0],p[2]*upSign,p[1]];
    else if(up===1)out=[p[0],p[1]*upSign,-p[2]];
    else if(up===0)out=[-p[1],p[0]*upSign,p[2]];
    else throw Error('지원하지 않는 상향 축입니다.');
    return out.map(v=>v*scale);
  }
  async function readObj(file) {
    const verts=[],tris=[],text=await file.text();
    for(const line of text.split(/\r?\n/)) {
      const parts=line.split('#')[0].trim().split(/\s+/);
      if(parts[0]==='v'&&parts.length>=4){const p=parts.slice(1,4).map(Number);if(!p.every(Number.isFinite))throw Error('잘못된 OBJ 정점');verts.push(p)}
      else if(parts[0]==='f') {
        const ids=parts.slice(1).map(s=>{const n=Number(s.split('/')[0]);return n<0?verts.length+n:n-1});
        if(ids.some(i=>!Number.isInteger(i)||i<0||i>=verts.length))throw Error('잘못된 OBJ 면 인덱스');
        tris.push(...triangulate(ids,verts));
      }
    }
    return {vertices:verts.map(p=>convert(p,{},false)),triangles:tris};
  }
  let fbxModules;
  async function readFbx(file) {
    if(!fbxModules) {
      const map=document.createElement('script');map.type='importmap';map.textContent=JSON.stringify({imports:{three:'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js'}});document.head.append(map);
      fbxModules=Promise.all([import('https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js'),import('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/FBXLoader.js')]).catch(e=>{fbxModules=null;throw Error('FBX 로더를 연결할 수 없습니다. 인터넷 연결을 확인하거나 OBJ를 사용하세요.')});
    }
    const [T,{FBXLoader}]=await fbxModules,buf=await file.arrayBuffer(),settings=fbxSettings(buf);
    const manager=new T.LoadingManager();
    manager.setURLModifier(url=>/^(data:|blob:)/.test(url)?url:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==');
    const scene=new FBXLoader(manager).parse(buf,'');scene.updateMatrixWorld(true);
    const vertices=[],triangles=[],v=new T.Vector3();
    scene.traverse(obj=>{
      if(!obj.isMesh||!obj.geometry)return;
      const pos=obj.geometry.getAttribute('position'),idx=obj.geometry.getIndex(),base=vertices.length;
      if(!pos)return;
      for(let i=0;i<pos.count;i++){v.fromBufferAttribute(pos,i).applyMatrix4(obj.matrixWorld);vertices.push(convert([v.x,v.y,v.z],settings,true))}
      const count=idx?idx.count:pos.count;
      for(let i=0;i+2<count;i+=3)triangles.push([0,1,2].map(j=>base+(idx?idx.getX(i+j):i+j)));
    });
    return {vertices,triangles};
  }
  q('mi-file').onchange=async e=>{
    const files=Array.from(e.target.files);e.target.value='';
    for(const file of files) {
      try {
        status(file.name+' 읽는 중...');
        const data=/\.fbx$/i.test(file.name)?await readFbx(file):await readObj(file);
        if(!data.triangles.length||data.vertices.some(p=>!p.every(Number.isFinite)))throw Error('표시할 메시가 없습니다.');
        const item={id:Date.now()+'-'+(++counter)+'-'+Math.random().toString(36).slice(2),name:file.name,...data};
        attach(item);renderList();const saved=await save(item);
        status(file.name+' 배치 완료'+(saved?' · 브라우저에 저장됨':' · 이번 세션에만 유지됨'));
      }catch(err){status(file.name+' 실패 · '+(err.message||String(err)))}
    }
  };
  openDb().then(database=>{
    db=database;if(!db)return;
    try {const req=db.transaction('meshes','readonly').objectStore('meshes').getAll();
      req.onsuccess=()=>{for(const item of req.result)if(!items.some(x=>x.id===item.id))attach(item);renderList()};
    }catch{}
  });
}