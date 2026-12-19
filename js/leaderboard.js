"use strict";
/* Bảng xếp hạng. Nguồn dữ liệu chung, thử theo thứ tự:
   1) API /api/leaderboard trên Vercel (Upstash Redis), tự cập nhật mỗi 5 giây;
   2) khả năng db của artifact trên claude.ai (nếu có và có quyền ghi);
   3) không có: chỉ dùng kết quả trên máy và mã kết quả giáo viên nhập.
   Luôn gộp thêm kết quả lưu trên máy, rồi xếp hạng và vẽ bục top 3. */
const DBROWS={16:[],17:[]};let DB=null,dbState='loading',boardMode='off';
const cleanRow=x=>({id:String(x.id||''),name:cleanName(x.name),score:Number(x.score)||0,time:Number(x.time)||0,correct:Number(x.correct)||0});
async function apiGet(L){
  const r=await fetch(API+'leaderboard?lesson='+L);
  if(!r.ok)throw new Error('http');
  const j=await r.json();
  if(!j||j.ok!==true||!Array.isArray(j.rows))throw new Error('format');
  return j.rows.map(cleanRow);
}
async function pollAPI(L){
  DBROWS[L]=await apiGet(L);refreshBoards();
}
async function initAPI(){
  if(typeof fetch!=='function')return false;
  try{
    await pollAPI(16);boardMode='api';dbState='on';
    /* Chỉ màn hình giáo viên (chiếu lên lớp) mới tự làm mới; học sinh chỉ tải bảng một lần sau khi nộp bài. */
    setInterval(()=>{
      if(document.hidden||!$('#teacher')||$('#teacher').classList.contains('hide'))return;
      pollAPI(tLesson).catch(()=>{});
    },5000);
    refreshBoards();return true;
  }catch(e){return false;}
}
async function initDB(){
  if(await initAPI())return;
  try{
    const api=window.claude&&window.claude.use?await window.claude.use('db'):null;
    if(!api){dbState='off';refreshBoards();return;}
    DB=api;boardMode='db';
    [16,17].forEach(L=>{
      try{
        DB.collection('lb'+L).onSnapshot(snap=>{
          DBROWS[L]=snap.docs.map(d=>{const x=d.data();return{id:String(d.id||x.id||''),name:cleanName(x.name),score:Number(x.score)||0,time:Number(x.time)||0,correct:Number(x.correct)||0};});
          dbState='on';refreshBoards();
        },()=>{dbState='off';refreshBoards();});
      }catch(e){dbState='off';}
    });
  }catch(e){dbState='off';refreshBoards();}
}
async function saveRemote(r){
  if(boardMode==='api'){
    try{
      const res=await fetch(API+'leaderboard',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:r.id,lesson:r.lesson,name:r.name,score:r.score,time:Math.round(r.time),correct:r.correct})});
      const j=await res.json();
      if(res.ok&&j&&j.ok){try{await pollAPI(r.lesson);}catch(e){}return true;}
    }catch(e){}
    return false;
  }
  if(!DB)return false;
  try{await DB.doc('lb'+r.lesson+'/'+r.id).set({name:r.name,score:r.score,time:r.time,correct:r.correct,ts:Date.now()});return true;}catch(e){return false;}
}
function rowsFor(L){
  const all=[...DBROWS[L],...loadLocal().filter(r=>r.lesson===L)];
  const seen=new Set(),best=new Map();
  all.forEach(r=>{
    if(r.id&&seen.has(r.id))return; if(r.id)seen.add(r.id);
    const k=r.name.toLowerCase(),b=best.get(k);
    if(!b||r.score>b.score||(r.score===b.score&&r.time<b.time))best.set(k,r);
  });
  return [...best.values()].sort((a,b)=>b.score-a.score||a.time-b.time);
}
function podium(rows){
  const w=el('div','podium');
  [1,0,2].forEach(i=>{const r=rows[i];if(!r)return;const c=el('div','pc p'+(i+1));c.append(el('div','pn',r.name),el('div','ps',String(r.score)+' điểm'),el('div','pb',String(i+1)));w.append(c);});
  return w;
}
function drawBoard(box,L,myId,limit){return drawRows(box,rowsFor(L),r=>r.id&&r.id===myId,limit);}
/* Vẽ bục top 3 và bảng; isMe(r) đánh dấu dòng của mình. Dùng chung cho bảng xếp hạng và phòng thi. */
function drawRows(box,rows,isMe,limit){
  box.replaceChildren();
  if(!rows.length){box.append(el('p','note','Chưa có kết quả nào.'));return rows;}
  box.append(podium(rows));
  const t=el('table'),h=el('tr');
  [['#','n'],['Tên',''],['Điểm','n'],['Thời gian','n']].forEach(([x,c])=>h.append(Object.assign(el('th',c,x))));
  t.append(h);
  rows.slice(0,limit||10).forEach((r,i)=>{
    const tr=el('tr',isMe&&isMe(r)?'me':'');
    tr.append(el('td','n',String(i+1)),el('td','',r.name),el('td','n',String(r.score)),el('td','n',fmt(r.time)));
    t.append(tr);
  });
  box.append(t);return rows;
}
let myId=null,myLesson=16,tLesson=16;
/* Vẽ lại các bảng đang hiện: màn hình kết quả (trang học sinh) và bảng của trang giáo viên. */
function refreshBoards(){
  const rs=$('#result');
  if(rs&&!rs.classList.contains('hide')&&typeof S!=='undefined')drawBoard($('#rBoard'),S.lesson,myId,10);
  const te=$('#teacher');
  if(te&&!te.classList.contains('hide')){drawBoard($('#tBoard'),tLesson,null,15);
    $('#dbNote').textContent=boardMode==='api'?'Bảng chung của cả lớp, tự cập nhật mỗi 5 giây.':(boardMode==='db'?'Đang đọc bảng chung. Kết quả của học sinh có quyền ghi sẽ tự hiện; các em khác dùng mã kết quả.':'Bảng chung chưa kết nối. Bảng này chỉ gồm kết quả trên máy này và các mã bạn nhập.');
    const ar=$('#adminRow');if(ar)ar.classList.toggle('hide',!(boardMode==='api'&&typeof ME!=='undefined'&&ME.user));}
}
