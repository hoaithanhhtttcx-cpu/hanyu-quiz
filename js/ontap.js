"use strict";
/* Trang ôn tập ở nhà (on-tap/): danh sách bài dạng thẻ, chọn chế độ ("Cả bài" / "Chỉ ôn câu sai lần trước"),
   gắn sự kiện, nút Back và khởi động theo địa chỉ ("#/bai/16" đang làm, "#/ket-qua" kết quả; xem js/router.js).
   Mỗi nút bài [data-l] trong #cards được bọc thành một thẻ: trạng thái khoá, điểm cao nhất/số lần trên máy này,
   nút chế độ, nút "Làm tiếp" (khung #resume chuyển vào thẻ của bài đang dở), top 5 của bài. */
const CARD={open:false};   // open: đang mở bảng chọn chế độ của thẻ S.lesson
/* Khớp các nút bài trong #cards với LESSONS (bài giáo viên tải lên / đã xoá): thêm nút bài mới, bỏ nút bài không còn, sửa tên, xếp theo số bài. */
function cardsSync(){
  const box=$('#cards'),btns={};$$('#cards [data-l]').forEach(b=>{btns[b.dataset.l]=b;});
  Object.keys(btns).forEach(k=>{if(!LESSONS[k])btns[k].remove();});
  let prev=null;
  Object.keys(LESSONS).map(Number).sort((a,b)=>a-b).forEach(L=>{
    let b=btns[L];
    if(!b){b=el('button','lesson');b.dataset.l=L;b.setAttribute('aria-pressed','false');b.append(el('b'),el('span','',LESSONS[L].qs.length+' câu'));}
    b.querySelector('b').textContent=LESSONS[L].title;
    if(prev)prev.after(b);else box.prepend(b);
    prev=b;
  });
}
function cardsInit(){
  $$('#cards [data-l]').forEach(b=>{
    const L=+b.dataset.l,c=el('div','lcard'),m=el('div','lmodes hide');c.dataset.card=L;
    b.replaceWith(c);c.append(b);b.append(el('span','lk'),el('span','st'));
    const full=el('button','btn','Cả bài ('+LESSONS[L].qs.length+' câu)'),wr=el('button','btn ghost'),tb=el('button','link','Xem top 5'),top=el('div','ltop hide');
    full.dataset.mode='full';wr.dataset.mode='wrong';
    full.onclick=()=>startQuiz('full');wr.onclick=()=>startQuiz('wrong');tb.onclick=()=>topToggle(L,top);
    m.append(full,wr,tb,top);c.append(m);
    b.setAttribute('aria-expanded','false');b.onclick=()=>cardPick(L);
  });
}
/* Bấm thẻ bài: bài mở thì mở bảng chọn chế độ; bài khoá thì hỏi lại máy chủ rồi mở hoặc hiện popup khoá. */
function cardPick(L){
  const same=S.lesson===L&&CARD.open;
  S.lesson=L;pickUI();
  if(same){CARD.open=false;cardsRender();return;}
  const st=gateState(L);
  CARD.open=st==='open';cardsRender();gateRender();
  if(st==='closed'||st==='live'||st==='error')gateLoad().then(()=>{
    if(S.lesson!==L)return;
    if(gateState(L)==='open'){CARD.open=true;cardsRender();}else gateDialog();
  });
}
/* Điểm cao nhất và số lần làm "Cả bài" trên máy này (quiz_local_v1, bỏ mã kết quả giáo viên nhập), nút ôn câu sai. */
function cardsRender(){
  const loc=loadLocal(),w=wrongGet();
  $$('[data-card]').forEach(c=>{
    const L=+c.dataset.card,rs=loc.filter(r=>r&&r.lesson===L&&!/^m/.test(String(r.id)));
    const best=rs.reduce((m,r)=>Math.max(m,+r.score||0),0),n=(w[L]||[]).length,on=CARD.open&&L===S.lesson;
    c.querySelector('.st').textContent=rs.length?'Cao nhất '+best+' · '+rs.length+' lần':'Chưa làm';
    const b=c.querySelector('[data-mode="wrong"]');b.classList.toggle('hide',!n);b.textContent='Chỉ ôn câu sai lần trước ('+n+' câu)';
    c.querySelector('.lmodes').classList.toggle('hide',!on);c.querySelector('[data-l]').setAttribute('aria-expanded',String(on));
  });
}
/* Top 5 gọn của một bài (bảng chung nếu có, gộp kết quả trên máy). */
async function topToggle(L,box){
  if(box.classList.toggle('hide'))return;
  box.replaceChildren(el('p','note','Đang tải…'));
  if(boardMode==='api')try{await pollAPI(L);}catch(e){}
  drawRows(box,rowsFor(L),null,5,true);
}
/* Danh sách: bài làm dở trong tab hiện trong thẻ của bài đó. */
function goHome(){
  stopTimer();show('home');CARD.open=false;
  const n=$('#name');if(!n.value)n.value=nameGet();
  resumeRender();gateRender();cardsRender();
}
function resumeRender(){
  const d=draftLoad(),box=$('#resume');box.classList.toggle('hide',!d);
  if(!d)return;
  const c=$('[data-card="'+d.lesson+'"]');if(c&&box.parentNode!==c)c.insertBefore(box,c.children[1]);
  const at=', câu '+(d.i+1)+'/'+d.qs.length;
  $('#resumeT').textContent=(d.mode==='wrong'?'Bạn đang ôn câu sai bài ':'Bạn đang làm dở bài ')+d.lesson+at;
  $('#resumeGo').textContent='Làm tiếp câu '+(d.i+1)+'/'+d.qs.length;
}
/* Về danh sách bằng nút trong trang: nếu mục lịch sử trước là danh sách thì lùi về đó (Back sau đó không quay lại màn cũ). */
function navHome(){
  const st=hstate();
  if(st.back&&histGo(-1))return;
  nav(location.pathname,{replace:true,state:{s:'home'}});
}
/* Làm tiếp bài dở (nút Làm tiếp, tải lại, Forward). Bài bị khoá trong lúc đi vắng thì về danh sách và hiện hộp khoá.
   how: 'push' thêm mục '#/bai/N', 'replace' thay mục hiện tại, không có thì giữ địa chỉ. */
async function resumeTry(how){
  const d=draftLoad();
  if(!d){nav(location.pathname,{replace:true,state:{s:'home'}});goHome();return;}
  if(GATE.mode==='loading'||GATE.mode==='error')await gateLoad();   // chờ máy chủ báo bài nào được mở, chưa hiện câu hỏi
  const d2=draftLoad();if(!d2){goHome();return;}
  const st=gateState(d2.lesson);
  if(st==='open'){
    const u='#/bai/'+d2.lesson;
    if(how==='push')nav(u,{state:{s:'quiz',back:1}});else if(how==='replace')nav(u,{replace:true,state:{s:'quiz',back:hstate().back}});
    resumeQuiz(d2);return;
  }
  if(st!=='error')draftClear();   // máy chủ lỗi: giữ bài dở để thử lại sau
  S.lesson=d2.lesson;pickUI($('#name').value?'':d2.name);
  if(how!=='push')nav(location.pathname,{replace:true,state:{s:'home'}});
  goHome();gateDialog();
}

$('#next').onclick=nextQ;
$('#clr').onclick=()=>{if(S.locked)return;S.picked=[];renderOrder();};
$('#chk').onclick=checkOrder;
$('#again').onclick=()=>startQuiz();
$('#home2').onclick=()=>{navHome();goHome();};
$('#orderBtns').classList.add('hide');
$('#name').addEventListener('keydown',e=>{if(e.key==='Enter'&&CARD.open)startQuiz('full');});
$('#resumeGo').onclick=()=>resumeTry('push');
$('#resumeX').onclick=()=>{const b=$('#resumeX');
  if(!b.dataset.sure){b.dataset.sure='1';b.textContent='Bấm lần nữa để bỏ';setTimeout(()=>{delete b.dataset.sure;b.textContent='Bỏ bài này';},4000);return;}
  delete b.dataset.sure;b.textContent='Bỏ bài này';draftClear();resumeRender();};
$('#gateDlgX').onclick=()=>gateDialogClose(false);
$('#gateDlgGo').onclick=()=>gateDialogClose(true);
$('#gateDlg').addEventListener('click',e=>{if(e.target.id==='gateDlg')gateDialogClose(false);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#gateDlg').classList.contains('hide'))gateDialogClose(false);});
$$('[data-gate]').forEach(a=>{a.href=pageUrl('gate');});

/* Nút Back/Forward của trình duyệt. */
window.addEventListener('popstate',()=>{
  if(popSkip())return;
  const r=route();
  stopTimer();$('#gateDlg').classList.add('hide');
  if(r.lesson)resumeTry();
  else if(r.result){const d=resultLoad();if(d)renderResult(d);else{nav(location.pathname,{replace:true,state:{s:'home'}});goHome();}}
  else goHome();
});
/* Trang được trả lại từ bộ nhớ đệm (bfcache): tính lại đồng hồ câu đang làm theo giờ thật; ở danh sách thì vẽ lại. */
window.addEventListener('pageshow',e=>{
  if(!e.persisted)return;
  if(!$('#home').classList.contains('hide')){goHome();return;}
  if(S.locked||$('#quiz').classList.contains('hide'))return;
  S.t0=performance.now()-Math.max(0,Math.min(Date.now()-S.qAt,S.limit*1000));
});

/* Khoá ôn tập: tải khi mở trang, rồi hỏi lại mỗi 15 giây khi đang ở danh sách. (Thẻ bài dựng trong boot, sau khi nạp bài.) */
gateLoad();
setInterval(()=>{if(GATE.mode==='api'&&!document.hidden&&!$('#home').classList.contains('hide'))gateLoad();},15000);
const dbReady=initDB();
/* Khởi động theo địa chỉ: "Ôn lại bài này ở nhà" từ phòng thi (START_KEY) → bắt đầu bài mới; #/bai/N có bài dở → làm tiếp;
   #/ket-qua có kết quả → vẽ lại; còn lại → danh sách. */
(async function boot(){
  await window.LESSONS_READY;   // bài giáo viên tải lên (js/lessons-remote.js)
  cardsSync();cardsInit();gateRender();
  const r=route(),go=ssGet(START_KEY);ssSet(START_KEY,null);
  if(fresh(go)&&r.lesson&&go.lesson===r.lesson&&LESSONS[r.lesson]){
    nav(location.pathname,{replace:true,state:{s:'home'}});   // Back từ bài mới về danh sách
    S.lesson=r.lesson;pickUI($('#name').value?'':cleanName(go.name));goHome();startQuiz('full');return;
  }
  if(r.lesson&&draftLoad()){resumeTry();return;}
  const d=r.result?resultLoad():null;
  if(d){renderResult(d);dbReady.then(()=>{if(!$('#result').classList.contains('hide')&&myId===d.rec.id)resultRank();});return;}
  const st=hstate();
  nav(location.pathname,{replace:true,state:{s:'home',back:st.s==='home'?st.back:undefined}});
  goHome();
})();
