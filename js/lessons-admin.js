"use strict";
/* Trang giáo viên, tab Bài học: danh sách bài (mở cho ôn tập, tải về để sửa, quay lại bản trước, xoá),
   tải bài lên từ file Excel (kiểm tra theo dòng, xem thử, xuất bản). Đọc và kiểm tra file: js/lesson-format.js. Máy chủ: api/admin.js. */
const TG={open:[],live:[]},TL={meta:{},imp:null,file:null,fname:'',mode:''};   // mode: 'xlsx' (tải file lên) | 'ai' (js/ai-admin.js)
const isAdminUser=()=>!!(ME.user&&ME.user.role==='admin');
const fmtAt=t=>{if(!t)return'';const d=new Date(t),p=n=>String(n).padStart(2,'0');return p(d.getHours())+':'+p(d.getMinutes())+' '+p(d.getDate())+'/'+p(d.getMonth()+1);};

async function gateLoadT(){
  const [pr,lr]=await Promise.all([
    fetch(API+'practice',{cache:'no-store'}).then(r=>r.json()).catch(()=>null),
    adminApi('GET',{a:'lessons'}).catch(()=>({ok:false}))
  ]);
  if(pr&&pr.ok){TG.open=pr.open.map(Number);TG.live=(pr.live||[]).map(Number);}
  if(lr.ok){TL.meta={};lr.body.lessons.forEach(m=>{TL.meta[m.n]=m;});}
  gateTeacherRender();
}
/* Sau khi xuất bản / quay lại / xoá: nạp lại bài, làm mới mọi chỗ đang liệt kê bài. */
async function lessonsChanged(){
  await reloadLessons(true);
  const sel=$('#rlesson');if(sel){const v=sel.value;sel.replaceChildren();roomCardInit();if([...sel.options].some(o=>o.value===v))sel.value=v;}
  if(typeof boardButtons==='function')try{boardButtons();}catch(e){}
  await gateLoadT();
}

function gateTeacherRender(){
  const nums=new Set([...Object.keys(LESSONS).map(Number),...Object.values(TL.meta).filter(m=>m.deleted).map(m=>m.n)]);
  $('#gateRows').replaceChildren(...[...nums].sort((a,b)=>a-b).map(L=>{
    const m=TL.meta[L],Ls=LESSONS[L],row=el('div','lessonRow'),d=el('div','grow'),t=el('div'),acts=el('div','row lessonActs');
    if(!Ls){   // bài đã bị xoá: chỉ còn nút khôi phục
      t.append(el('b','','Bài '+L+' · đã xoá'),el('div','note','Xoá bởi '+(m.by||'?')+' lúc '+fmtAt(m.at)+'. Học sinh không còn thấy bài này.'));
      acts.append(actBtn('↩ Khôi phục','Bấm lần nữa để khôi phục',()=>lessonRevert(L)));
      d.append(t);row.append(d,acts);row.classList.add('deleted');return row;
    }
    const open=TG.open.includes(L),live=TG.live.includes(L);
    t.append(el('b','',Ls.title),el('div','note',Ls.qs.length+' câu · '+(m?'sửa lần cuối: '+m.by+', '+fmtAt(m.at):'bài có sẵn')));
    d.append(t);
    if(PRACTICE_ON){   // ôn tập đang tắt (js/config.js): không hiện trạng thái khoá và công tắc
      t.append(el('div','note',live?(open?'Đang thi trên lớp: tạm khoá, tự mở lại khi phòng kết thúc':'Đang thi trên lớp · đang khoá'):open?'Đang mở cho ôn tập':'Đang khoá'));
      /* Công tắc bật/tắt: nhìn vào biết ngay bài nào đang mở cho ôn tập. */
      const b=el('button','switch');b.setAttribute('role','switch');b.setAttribute('aria-checked',String(open));
      b.setAttribute('aria-label','Mở cho ôn tập '+Ls.title);b.title=open?'Đang mở · bấm để khoá':'Đang khoá · bấm để mở';
      b.dataset.gl=L;b.onclick=()=>gateToggle(L,!open,b);
      d.append(b);
    }
    const dl=el('button','btn small ghost','⬇ Tải về để sửa');dl.type='button';dl.onclick=()=>lessonDownload(L,dl);acts.append(dl);
    const rv=el('button','btn small ghost','🤖 Nhờ AI rà');rv.type='button';rv.title='Sao chép lời nhắn để một AI duyệt lại bài này';rv.onclick=()=>aiReview(L,rv);acts.append(rv);
    if(m)acts.append(actBtn('↩ Bản trước','Bấm lần nữa: quay lại bản trước',()=>lessonRevert(L)));
    if(isAdminUser())acts.append(actBtn('🗑 Xoá','Bấm lần nữa để xoá bài '+L,()=>lessonDelete(L),'danger'));
    row.append(d,acts);return row;
  }));
}
/* Nút cần bấm hai lần (lần đầu đổi chữ để hỏi lại, 4 giây không bấm thì trở lại). */
function actBtn(label,sure,fn,cls){
  const b=el('button','btn small ghost'+(cls?' '+cls:''),label);b.type='button';
  b.onclick=()=>{
    if(!b.dataset.sure){b.dataset.sure='1';b.textContent=sure;b.classList.add('sure');setTimeout(()=>{if(b.isConnected){delete b.dataset.sure;b.textContent=label;b.classList.remove('sure');}},4000);return;}
    b.disabled=true;fn();
  };
  return b;
}
const lessonErr=r=>r.status===409&&r.body.error==='live'?'Bài này đang có phòng thi. Kết thúc phòng rồi làm lại.':r.status===403?'Chỉ tài khoản quản trị làm được việc này.':r.status===0?'Không kết nối được máy chủ.':'Không thực hiện được (mã '+r.status+(r.body&&r.body.error?', '+r.body.error:'')+').';
async function lessonRevert(L){
  const r=await adminApi('POST',null,{action:'revertLesson',n:L});
  $('#gateMsg').textContent=r.ok?'Đã quay lại bản trước của bài '+L+'.':lessonErr(r);
  await lessonsChanged();
}
async function lessonDelete(L){
  const r=await adminApi('POST',null,{action:'deleteLesson',n:L});
  $('#gateMsg').textContent=r.ok?'Đã xoá bài '+L+'. Lỡ tay thì bấm Khôi phục.':lessonErr(r);
  await lessonsChanged();
}
function saveBlob(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},1000);}
async function lessonDownload(L,btn){
  const m=TL.meta[L],msg=$('#gateMsg');btn.disabled=true;
  try{
    if(m&&m.file){
      const r=await adminApi('GET',{a:'lessonFile',n:L});
      if(!r.ok){msg.textContent=lessonErr(r);return;}
      const bin=atob(r.body.file),u8=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u8[i]=bin.charCodeAt(i);
      saveBlob(new Blob([u8],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'bai-'+L+'.xlsx');
    }else{   // bài có sẵn, hoặc xuất bản từ "Soạn bằng AI" mà không kèm file: dựng file từ bài trên file mẫu
      const u8=await aiMakeXlsx(Object.assign({},LESSONS[L],{n:L}));
      if(u8){saveBlob(new Blob([u8],{type:XLSX_TYPE}),'bai-'+L+'.xlsx');return;}
      const r=await fetch('../mau/bai-'+L+'.xlsx');
      if(!r.ok){msg.textContent='Chưa tạo được file Excel cho bài '+L+'. Dùng File mẫu để soạn lại.';return;}
      saveBlob(await r.blob(),'bai-'+L+'.xlsx');
    }
  }finally{btn.disabled=false;}
}

/* ---------- Tải bài lên ---------- */
async function impOpen(file){
  const box=$('#imp'),msg=$('#gateMsg');msg.textContent='';
  if(!file)return;
  if(!/\.xlsx$/i.test(file.name)){impShowError('File "'+file.name+'" không phải Excel (.xlsx). Nếu soạn bằng Google Sheets: Tệp → Tải xuống → Microsoft Excel (.xlsx).');return;}
  if(file.size>1024*1024){impShowError('File lớn quá ('+Math.round(file.size/1024)+' KB). File một bài thường dưới 100 KB: hãy xoá ảnh hoặc trang tính thừa.');return;}
  if(TL.mode==='ai'||!$('#ai').classList.contains('hide'))aiClose();
  box.classList.remove('hide');box.replaceChildren(el('p','note','Đang đọc file…'));$('#lessonList').classList.add('hide');
  try{
    const buf=await file.arrayBuffer(),sheets=await LessonFormat.readXlsx(buf);
    TL.imp=LessonFormat.parseWorkbook(sheets);TL.file=buf;TL.fname=file.name;TL.mode='xlsx';
  }catch(e){impShowError('Không đọc được file "'+file.name+'". Hãy mở lại bằng Excel, lưu dạng .xlsx rồi tải lên lại.');return;}
  impRender();
}
function impShowError(t){const box=$('#imp');box.classList.remove('hide');$('#lessonList').classList.add('hide');box.replaceChildren(el('div','impSum bad',t),impButtons(false));}
function impClose(){
  const ai=TL.mode==='ai';TL.imp=TL.file=null;TL.mode='';$('#imp').classList.add('hide');$('#imp').replaceChildren();$('#impFile').value='';
  if(ai)aiClose();else $('#lessonList').classList.remove('hide');
}
function impButtons(canPublish,n){
  const r=el('div','row impBtns');
  if(canPublish){const p=el('button','btn','Xuất bản bài '+n);p.id='impGo';p.type='button';p.onclick=impPublish;r.append(p);}
  if(TL.mode==='ai'){   // khung AI vẫn mở ở trên: sửa trong ô kết quả rồi bấm Kiểm tra
    const up=el('button','btn ghost','↑ Sửa ô kết quả');up.type='button';up.onclick=()=>{$('#aiText').focus();$('#aiText').scrollIntoView({behavior:'smooth',block:'center'});};
    const x=el('button','btn ghost','Đóng');x.type='button';x.onclick=impClose;
    r.append(up,x);return r;
  }
  const again=el('button','btn ghost','Chọn file khác');again.type='button';again.onclick=()=>$('#impFile').click();
  const x=el('button','btn ghost','Huỷ');x.type='button';x.onclick=impClose;
  r.append(again,x);return r;
}
const qKind=q=>q.t==='order'?'Sắp xếp':q.k||'Trắc nghiệm';
const qText=q=>q.t==='order'?q.q.replace(/^Sắp xếp thành câu: “|”$/g,''):q.k==='Sửa câu sai'?q.s:q.k==='Điền từ'?q.q.replace(/^Chọn từ điền vào chỗ trống: /,''):q.q;
const qKey=q=>{const{row,bad,num,src,...x}=q;return JSON.stringify(x);};
function impRender(){
  const {lesson:L,issues,stats}=TL.imp,box=$('#imp');
  const errs=issues.filter(i=>i.level==='err'),warns=issues.filter(i=>i.level==='warn');
  const out=[];
  /* Tổng kết */
  const sum=el('div','impSum '+(errs.length?'bad':'ok'));
  if(L&&stats)sum.append(el('b','',(L.n>=13&&L.n<=25?L.title:'Bài ?')+' — '+stats.total+' câu'),el('div','',stats.total?Object.entries(stats.count).map(([k,v])=>v+' '+k.toLowerCase()).join(' · '):''));
  sum.append(el('div','impCount',(errs.length?'🔴 '+errs.length+' lỗi phải sửa':'✅ Không có lỗi')+(warns.length?' · 🟡 '+warns.length+' lưu ý':'')+(stats?' · '+(stats.total-new Set(errs.map(e=>e.row)).size)+' câu ổn':'')));
  out.push(sum);
  /* Bài đã có: thay bản cũ, tóm tắt thay đổi */
  if(L&&LESSONS[L.n]&&!errs.length){
    const old=LESSONS[L.n].qs.map(qKey),nw=L.qs.map(qKey),same=nw.filter(k=>old.includes(k)).length,m=TL.meta[L.n];
    out.push(el('div','impNote','Bài '+L.n+' đã có ('+old.length+' câu, '+(m?'sửa lần cuối: '+m.by+', '+fmtAt(m.at):'bài có sẵn')+'). Xuất bản sẽ thay bản này: giữ nguyên '+same+' câu, mới hoặc sửa '+(nw.length-same)+' câu, bỏ '+(old.length-same)+' câu. Bản cũ vẫn quay lại được.'));
  }
  if(L&&TG.live.includes(L.n))out.push(el('div','impNote bad','Bài '+L.n+' đang có phòng thi: kết thúc phòng rồi mới xuất bản được.'));
  /* Lỗi và lưu ý: lỗi trước */
  if(issues.length){
    const list=el('div','impIssues');
    [...errs,...warns].forEach(i=>{
      const c=el('div','issue '+i.level);
      const where=i.where!==undefined?(i.where||'Cả bài'):(i.row?'Dòng '+i.row+' · ':'')+(i.sheet||'');   // where: bài soạn bằng AI (Câu N, #GHI NHỚ…)
      c.append(el('b','',(i.level==='err'?'🔴 ':'🟡 ')+where),el('div','',i.msg));
      list.append(c);
    });
    if(warns.some(i=>/phồn thể/.test(i.msg))){
      const fx=el('button','btn small ghost','Sửa giúp tôi: đổi chữ phồn thể sang giản thể');fx.type='button';
      fx.onclick=()=>{TL.mode==='ai'?aiFixTrad():impFixTrad();};list.append(fx);
    }
    out.push(list);
  }
  if(TL.mode==='ai')out.push(aiReviewTools(errs,warns));
  /* Xem thử từng câu */
  if(L&&L.qs.length){
    out.push(el('h3','impH','Xem thử ('+L.qs.length+' câu, theo thứ tự học sinh làm) — bấm vào câu để xem chi tiết'));
    const qs=el('div','impQs');
    L.qs.forEach((q,k)=>{
      const d=document.createElement('details');d.className='impQ'+(q.bad?' bad':'');
      const s=document.createElement('summary');
      if(TL.mode==='ai'){const c=document.createElement('input');c.type='checkbox';c.className='aiPick';c.dataset.num=q.num;c.title='Đánh dấu để nhờ AI soạn lại câu '+q.num;c.setAttribute('aria-label',c.title);s.append(c);}
      s.append(el('span','kind',(k+1)+' · '+qKind(q)),el('span','qt',qText(q)),el('span','row-no',q.num!=null?(q.num!==k+1?'AI đánh số '+q.num:''):'dòng '+q.row));
      if(q.src){const sr=el('span','row-no','📖 '+q.src);sr.title='Nguồn';s.append(sr);}
      d.append(s,impPreview(q,L));qs.append(d);
    });
    out.push(qs);
  }
  out.push(impButtons(!!L&&!errs.length&&!TG.live.includes(L.n),L&&L.n));
  box.replaceChildren(...out);
  box.scrollIntoView({behavior:'smooth',block:'start'});
}
/* Một câu như học sinh thấy (rút gọn): đề, các lựa chọn (đánh dấu đáp án), giải thích, khung Ghi nhớ. */
function impPreview(q,L){
  const p=el('div','impPrev');
  p.append(el('div','note',q.t==='order'?'Sắp xếp thành câu':q.q.startsWith('Chọn từ')?'Chọn từ điền vào chỗ trống':q.k==='Sửa câu sai'?'Câu này có lỗi. Chọn cách sửa đúng:':''));
  const big=el('div','prompt cn',q.t==='order'?q.q.replace(/^Sắp xếp thành câu: /,''):qText(q));big.lang=q.t==='order'?'vi':'zh';p.append(big);
  if(q.t==='order'){
    const w=el('div','chips');q.w.forEach(x=>{const c=el('span','chip cn',x);c.lang='zh';w.append(c);});
    p.append(el('div','note','Đáp án (web xáo trộn các mảnh cho học sinh):'),w);
    if(q.alts.length)p.append(el('div','note','Cách xếp khác cũng đúng: '+q.alts.map(a=>a.join(' ')).join(' | ')));
  }else{
    const o=el('div','impOpts');q.o.forEach((x,i)=>{const c=el('div','opt'+(i===q.a?' right':''),(i===q.a?'✓ ':'')+x);c.lang='zh';o.append(c);});
    p.append(o,el('div','note','Web xáo thứ tự 4 lựa chọn cho mỗi học sinh.'+(q.lim?' Thời gian trong phòng thi: '+q.lim+' giây.':'')));
  }
  if(q.e)p.append(el('div','impExp','Giải thích: '+q.e));
  if(q.f&&L.forms[q.f]){const f=el('div','formula');f.append(el('b','','Ghi nhớ '),document.createTextNode(L.forms[q.f]));p.append(f);}
  return p;
}
function impFixTrad(){
  const S=LessonFormat.toSimp,L=TL.imp.lesson;
  L.name=S(L.name);L.title=S(L.title);L.tips=L.tips.map(S);for(const k in L.forms)L.forms[k]=S(L.forms[k]);
  L.qs.forEach(q=>{['q','s','e'].forEach(k=>{if(typeof q[k]==='string')q[k]=S(q[k]);});if(q.o)q.o=q.o.map(S);if(q.w)q.w=q.w.map(S);if(q.alts)q.alts=q.alts.map(a=>a.map(S));});
  TL.imp.issues=TL.imp.issues.filter(i=>!/phồn thể/.test(i.msg));
  impRender();
  $('#gateMsg').textContent='Đã đổi chữ phồn thể sang giản thể trên web. Nhớ sửa cả trong file Excel để lần sau tải lên không bị báo lại.';
}
function b64(buf){const u8=new Uint8Array(buf);let s='';for(let i=0;i<u8.length;i+=0x8000)s+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000));return btoa(s);}
async function impPublish(){
  const L=TL.imp.lesson,btn=$('#impGo'),msg=$('#gateMsg');
  btn.disabled=true;btn.textContent='Đang xuất bản…';
  const lesson={n:L.n,name:L.name,tips:L.tips,forms:L.forms,qs:L.qs.map(q=>{const{row,bad,num,...x}=q;return x;})};
  let file=TL.file;if(TL.mode==='ai'){const u8=await aiMakeXlsx(L);file=u8&&u8.buffer;}   // soạn bằng AI: kèm file Excel dựng từ bài, để "Tải về để sửa"
  const ai=TL.mode==='ai';
  const r=await adminApi('POST',null,{action:'publishLesson',lesson,file:file?b64(file):null});
  if(!r.ok){btn.disabled=false;btn.textContent='Xuất bản bài '+L.n;msg.textContent=lessonErr(r);return;}
  if(ai){$('#aiText').value='';aiSet(AI_TEXT,'');}
  impClose();
  await lessonsChanged();
  msg.textContent='Đã xuất bản '+r.body.lesson.title+' ('+L.qs.length+' câu). Học sinh mở trang sau khoảng 10 giây sẽ thấy bản mới.'+(PRACTICE_ON&&!TG.open.includes(L.n)?' Bài đang khoá: bật công tắc nếu muốn mở cho ôn tập.':'');
}
/* Chọn file, kéo thả vào tab */
function impInit(){
  $('#impFile').onchange=e=>impOpen(e.target.files[0]);
  $('#impPick').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('#impFile').click();}};
  const card=$('#gateCard'),dz=$('#impDrop');let n=0;
  card.addEventListener('dragenter',e=>{if(![...(e.dataTransfer.types||[])].includes('Files'))return;e.preventDefault();n++;dz.classList.remove('hide');});
  card.addEventListener('dragleave',()=>{if(--n<=0){n=0;dz.classList.add('hide');}});
  card.addEventListener('dragover',e=>e.preventDefault());
  card.addEventListener('drop',e=>{e.preventDefault();n=0;dz.classList.add('hide');const f=e.dataTransfer.files&&e.dataTransfer.files[0];if(f)impOpen(f);});
}
impInit();
