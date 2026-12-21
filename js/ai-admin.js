"use strict";
/* Trang giáo viên, tab Bài học: "🤖 Soạn bằng AI".
   1) điền thông tin bài  2) sao chép lời nhắn (js/ai-prompt.js) gửi AI kèm giáo trình / slide  3) dán kết quả về, web kiểm tra
   (LessonFormat.parseAiText, cùng luật với file Excel), xem thử, sửa bằng AI (sao chép lỗi, thay câu, ghép phần AI sửa), xuất bản.
   Phần xem thử và xuất bản dùng chung với "Tải bài lên" (js/lessons-admin.js, TL.mode==='ai'). */
const AI_FORM='hq_ai_form',AI_TEXT='hq_ai_text';
const AI={tpl:null};
const aiGet=(k,d)=>{try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v);}catch(e){return d;}};
const aiSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}};

/* Sao chép; không được (trình duyệt chặn) thì hiện chữ để giáo viên tự bôi đen. */
async function copyText(t,btn,fallbackBox){
  let ok=false;
  try{await navigator.clipboard.writeText(t);ok=true;}catch(e){
    const ta=document.createElement('textarea');ta.value=t;ta.setAttribute('readonly','');ta.style.cssText='position:fixed;top:0;left:0;opacity:0';
    document.body.append(ta);ta.select();try{ok=document.execCommand('copy');}catch(_){}ta.remove();
  }
  if(btn){const old=btn.dataset.label||btn.textContent;btn.dataset.label=old;btn.textContent=ok?'Đã sao chép ✓':'Chưa sao chép được';setTimeout(()=>{if(btn.isConnected)btn.textContent=old;},2500);}
  if(!ok&&fallbackBox){const ta=el('textarea','aiArea');ta.rows=8;ta.value=t;ta.readOnly=true;fallbackBox.replaceChildren(el('div','note','Trình duyệt không cho sao chép tự động. Bôi đen toàn bộ chữ dưới đây rồi sao chép:'),ta);ta.focus();ta.select();}
  return ok;
}
function aiForm(){
  const v=id=>$('#'+id).value.trim();
  return{n:v('aiN'),name:v('aiName'),points:$('#aiPoints').value,level:v('aiLevel'),note:v('aiNote'),
    counts:{tn:+v('aiTn')||0,sx:+v('aiSx')||0,sc:+v('aiSc')||0,dt:+v('aiDt')||0}};
}
function aiSync(){const f=aiForm();aiSet(AI_FORM,f);$('#aiPromptPre').textContent=AiPrompt.buildPrompt(f);}

function field(label,input,cls){const l=el('label','aiField'+(cls?' '+cls:''));l.append(el('span','',label),input);return l;}
function inp(id,type,val,attrs){const i=document.createElement('input');i.id=id;i.type=type;i.value=val==null?'':val;Object.assign(i,attrs||{});return i;}
function aiBuild(){
  const f=Object.assign({},AiPrompt.DEF,aiGet(AI_FORM,{})),c=Object.assign({},AiPrompt.DEF.counts,f.counts||{});
  const box=$('#ai'),head=el('div','top aiHead');
  const x=el('button','btn small ghost','Đóng');x.type='button';x.onclick=aiClose;
  head.append(el('h3','','🤖 Soạn bài bằng AI'),x);
  const intro=el('p','note','Web soạn sẵn lời nhắn cho AI (ChatGPT, Gemini, Claude…). Bạn gửi lời nhắn kèm giáo trình, slide của bài; AI trả về bài theo đúng khuôn; dán lại đây để web kiểm tra, xem thử rồi xuất bản.');

  const s1=el('section','aiStep');s1.append(el('h4','','1. Thông tin bài'));
  const g=el('div','aiGrid');
  const pts=document.createElement('textarea');pts.id='aiPoints';pts.className='aiArea';pts.rows=3;pts.value=f.points||'';pts.placeholder='Ví dụ:\n被 + tân ngữ + động từ + thành phần khác\nPhủ định: 没(有) đặt trước 被';
  g.append(field('Số bài',inp('aiN','number',f.n,{min:13,max:25,placeholder:'18'})),field('Tên bài',inp('aiName','text',f.name,{placeholder:'被字句',maxLength:40})));
  s1.append(g,field('Điểm ngữ pháp cần luyện (mỗi dòng một điểm). Để trống: AI đọc giáo trình, liệt kê trước để bạn duyệt rồi mới soạn.',pts,'wide'));
  const cnt=el('div','aiGrid four');
  [['aiTn','Trắc nghiệm',c.tn],['aiSx','Sắp xếp',c.sx],['aiSc','Sửa câu sai',c.sc],['aiDt','Điền từ',c.dt]].forEach(([id,l,v])=>cnt.append(field(l,inp(id,'number',v,{min:0,max:20}))));
  s1.append(el('div','note aiSub','Số câu mỗi dạng (khuôn gợi ý 6 · 5 · 5 · 4):'),cnt);
  const g2=el('div','aiGrid even');
  g2.append(field('Trình độ',inp('aiLevel','text',f.level)),field('Ghi chú thêm cho AI (không bắt buộc)',inp('aiNote','text',f.note,{placeholder:'Ví dụ: dùng từ vựng bài 16–17'})));
  s1.append(g2);

  const s2=el('section','aiStep');s2.append(el('h4','','2. Gửi cho AI'));
  const cp=el('button','btn','📋 Sao chép lời nhắn');cp.type='button';cp.id='aiCopy';
  const fb=el('div','aiFallback');
  cp.onclick=()=>{aiSync();copyText($('#aiPromptPre').textContent,cp,fb);};
  const det=document.createElement('details');det.className='aiPeek';det.append(el('summary','','Xem lời nhắn'),el('pre','aiPre'));det.lastChild.id='aiPromptPre';
  s2.append(el('div','row aiRow',''),el('p','note','Mở trang AI, dán lời nhắn, đính kèm giáo trình / slide (PDF, ảnh, PowerPoint) rồi gửi. Nếu để trống điểm ngữ pháp, AI sẽ liệt kê trước: đọc, sửa nếu cần, rồi trả lời "Đồng ý, soạn đi".'),fb,det);
  s2.querySelector('.aiRow').append(cp);

  const s3=el('section','aiStep');s3.append(el('h4','','3. Dán kết quả AI'));
  const ta=document.createElement('textarea');ta.id='aiText';ta.className='aiArea mono';ta.rows=8;ta.spellcheck=false;
  ta.placeholder='Dán toàn bộ câu trả lời của AI vào đây (phần bắt đầu bằng #BÀI …). Lời chào, khung mã ``` không sao, web tự bỏ qua.';
  ta.value=aiGet(AI_TEXT,'');
  let t0;ta.oninput=()=>{clearTimeout(t0);t0=setTimeout(()=>aiSet(AI_TEXT,ta.value),400);};
  const go=el('button','btn','Kiểm tra');go.type='button';go.id='aiCheck';go.onclick=aiCheck;
  const clr=actBtn('Xoá ô này','Bấm lần nữa để xoá',()=>{ta.value='';aiSet(AI_TEXT,'');$('#imp').classList.add('hide');clr.disabled=false;delete clr.dataset.sure;clr.textContent='Xoá ô này';clr.classList.remove('sure');});
  const r3=el('div','row aiRow');r3.append(go,clr);
  s3.append(ta,r3,el('div','note','Bản nháp được lưu trên máy này, tải lại trang không mất.'));

  box.replaceChildren(head,intro,s1,s2,s3,el('div','note aiMsg'));
  s1.querySelectorAll('input,textarea').forEach(i=>i.addEventListener('input',aiSync));
  aiSync();box.dataset.built='1';
}
function aiOpen(){
  const box=$('#ai');if(!box.dataset.built)aiBuild();
  box.classList.remove('hide');$('#lessonList').classList.add('hide');$('#imp').classList.add('hide');$('#gateMsg').textContent='';aiMsg('');
  box.scrollIntoView({behavior:'smooth',block:'start'});
}
function aiClose(){
  $('#ai').classList.add('hide');if(TL.mode==='ai'){TL.imp=null;TL.mode='';$('#imp').classList.add('hide');$('#imp').replaceChildren();}
  $('#lessonList').classList.remove('hide');
}
function aiMsg(t){const m=$('#ai .aiMsg');if(m)m.textContent=t||'';}
function aiCheck(){
  const text=$('#aiText').value;aiSet(AI_TEXT,text);
  TL.mode='ai';TL.file=null;TL.imp=LessonFormat.parseAiText(text);
  const fn=parseInt($('#aiN').value,10),L=TL.imp.lesson;
  if(L&&fn&&L.n!==fn)TL.imp.issues.unshift({level:'warn',where:'#BÀI',msg:'AI ghi bài '+L.n+', còn bạn điền bài '+fn+'. Xuất bản sẽ ghi vào bài '+L.n+'.'});
  $('#imp').classList.remove('hide');impRender();
}
/* Công cụ sửa bằng AI, hiện trong phần kiểm tra (impRender gọi khi TL.mode==='ai'). */
function aiReviewTools(errs,warns){
  const wrap=el('div','aiTools');
  const fb=el('div','aiFallback');
  if(errs.length||warns.length){
    const b=el('button','btn small'+(errs.length?'':' ghost'),'📋 Sao chép lỗi để gửi lại AI');b.type='button';
    b.onclick=()=>copyText(AiPrompt.buildFixMsg([...errs,...warns]),b,fb);
    wrap.append(el('div','row aiRow'),fb);wrap.firstChild.append(b);
  }
  const rep=el('div','aiBox');
  const reason=inp('aiReason','text','',{placeholder:'Lý do (không bắt buộc), ví dụ: dễ quá, lệch trọng tâm'});
  const rb=el('button','btn small ghost','📋 Sao chép yêu cầu soạn lại câu đã đánh dấu');rb.type='button';
  const fb2=el('div','aiFallback');
  rb.onclick=()=>{const nums=[...document.querySelectorAll('.aiPick:checked')].map(x=>x.dataset.num);
    if(!nums.length){aiMsg('Chưa đánh dấu câu nào: tích ô ☐ ở đầu câu chưa ưng trong phần xem thử bên dưới.');return;}
    copyText(AiPrompt.buildReplaceMsg(nums,reason.value),rb,fb2);aiMsg('Đã sao chép yêu cầu soạn lại câu '+nums.join(', ')+'. Dán vào AI, rồi dán câu trả lời vào ô bên dưới.');};
  rep.append(el('b','','Câu nào chưa ưng?'),el('div','note','Tích ô ☐ ở đầu câu đó trong phần xem thử, ghi lý do nếu muốn, rồi sao chép yêu cầu gửi AI.'),reason,el('div','row aiRow'),fb2);
  rep.querySelectorAll('.aiRow')[0].append(rb);
  const mg=el('div','aiBox');
  const pt=document.createElement('textarea');pt.id='aiPatch';pt.className='aiArea mono';pt.rows=4;pt.spellcheck=false;pt.placeholder='Dán phần AI gửi lại (các khối #CÂU đã sửa) vào đây. Câu cùng số sẽ được thay, câu số mới được thêm vào.';
  const mb=el('button','btn small','Ghép vào bài và kiểm tra lại');mb.type='button';mb.id='aiMerge';
  mb.onclick=()=>{
    if(!pt.value.trim()){aiMsg('Ô ghép đang trống.');return;}
    const r=LessonFormat.mergeAiText($('#aiText').value,pt.value);
    if(!r.replaced&&!r.added){aiMsg('Không thấy khối #CÂU / #KHỞI ĐỘNG / #GHI NHỚ nào trong phần vừa dán.');return;}
    $('#aiText').value=r.text;aiCheck();
    aiMsg('Đã ghép: thay '+r.replaced+' khối'+(r.added?', thêm '+r.added+' khối':'')+'. Kết quả kiểm tra mới ở bên dưới.');
  };
  mg.append(el('b','','Ghép phần AI sửa'),pt,el('div','row aiRow'));mg.lastChild.append(mb);
  wrap.append(rep,mg);
  if(TL.imp.lesson&&!errs.length){
    const dl=el('button','btn small ghost','⬇ Tải về file Excel');dl.type='button';
    dl.onclick=async()=>{dl.disabled=true;const u8=await aiMakeXlsx(TL.imp.lesson);dl.disabled=false;
      if(u8)saveBlob(new Blob([u8],{type:XLSX_TYPE}),'bai-'+TL.imp.lesson.n+'.xlsx');else aiMsg('Không tạo được file Excel trên trình duyệt này.');};
    const r=el('div','row aiRow');r.append(dl,el('span','note','để lưu hoặc sửa tiếp trong Excel'));wrap.append(r);
  }
  return wrap;
}
function aiFixTrad(){
  const ta=$('#aiText');ta.value=LessonFormat.toSimp(ta.value);aiCheck();
  aiMsg('Đã đổi chữ phồn thể sang giản thể trong ô kết quả.');
}

/* File Excel từ bài: điền vào file mẫu (giữ hướng dẫn, danh sách chọn, tô màu, cột Kiểm tra). */
const XLSX_TYPE='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
async function aiMakeXlsx(L){
  try{
    if(!AI.tpl){const r=await fetch('../mau/mau-soan-bai.xlsx');if(!r.ok)return null;AI.tpl=await r.arrayBuffer();}
    return await LessonFormat.writeLessonXlsx(AI.tpl.slice(0),L);
  }catch(e){return null;}
}

/* "Nhờ AI rà": sao chép lời nhắn rà bài, mở khung AI với bài hiện tại để ghép phần AI sửa. */
function aiReview(n,btn){
  const Ls=LESSONS[n];if(!Ls)return;
  const L=Object.assign({},Ls,{n}),text=LessonFormat.lessonToText(L);
  aiOpen();
  copyText(AiPrompt.buildReviewPrompt(text),btn,$('#ai .aiFallback'));
  $('#aiText').value=text;aiSet(AI_TEXT,text);
  $('#aiN').value=n;$('#aiName').value=LessonFormat.lessonName(L);$('#aiPoints').value='';aiSync();   // điểm ngữ pháp cũ là của bài khác
  aiCheck();
  aiMsg('Đã sao chép lời nhắn rà '+Ls.title+'. Dán vào AI (không cần gửi giáo trình), rồi dán phần AI sửa vào ô "Ghép phần AI sửa" bên dưới, kiểm tra lại và xuất bản.');
}
$('#aiOpen').onclick=aiOpen;
