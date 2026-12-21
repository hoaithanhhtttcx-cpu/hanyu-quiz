"use strict";
/* Trang giáo viên, tab Bài học: "🤖 Soạn bằng AI" theo từng bước, mỗi màn hình một việc:
   ① Bài số mấy (tuỳ chọn thêm đóng sẵn)  ② Gửi cho AI: sao chép tin nhắn mẫu (js/ai-prompt.js), mở ChatGPT / Gemini / Claude
   ③ Dán câu trả lời của AI: dán là tự kiểm tra (LessonFormat.parseAiText, cùng luật với file Excel)
   ④ Kết quả: ổn thì Xuất bản; có lỗi thì sao chép tin nhắn sửa lỗi gửi AI, dán câu AI sửa vào ô sửa (tự thay đúng câu).
   "✏️ Sửa" và "🤖 Nhờ AI kiểm tra" ở danh sách bài mở thẳng bước ④ với bài đó.
   Lưu trên máy này (localStorage): hq_ai_wiz {step, form, edit, orig, review}, hq_ai_text (bài đang soạn, dạng chữ #BÀI / #CÂU). */
const AI_WIZ='hq_ai_wiz',AI_TEXT='hq_ai_text';
const AI_SITES=[['ChatGPT','https://chatgpt.com/'],['Gemini','https://gemini.google.com/app'],['Claude','https://claude.ai/new']];
const AI={tpl:null,pick:new Set(),flash:'',flashBad:false};
const aiGet=(k,d)=>{try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v);}catch(e){return d;}};
const aiSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}};
const W0=()=>({step:1,form:{},edit:null,orig:'',review:false});
let W=Object.assign(W0(),aiGet(AI_WIZ,{}));
const wizSave=()=>aiSet(AI_WIZ,W);
const aiText=()=>aiGet(AI_TEXT,'');
const aiSetText=t=>aiSet(AI_TEXT,t);
const aiDirty=()=>W.edit!=null?aiText()!==W.orig:W.step>1||!!aiText().trim();   // có gì chưa xuất bản (sửa bài: đã khác bản gốc)
const aiLessonOk=n=>n>=13&&n<=25;

/* Sao chép; trình duyệt chặn thì hiện chữ để giáo viên tự bôi đen. */
async function copyText(t,btn,fallbackBox){
  let ok=false;
  try{await navigator.clipboard.writeText(t);ok=true;}catch(e){
    const ta=document.createElement('textarea');ta.value=t;ta.setAttribute('readonly','');ta.style.cssText='position:fixed;top:0;left:0;opacity:0';
    document.body.append(ta);ta.select();try{ok=document.execCommand('copy');}catch(_){}ta.remove();
  }
  if(btn){const old=btn.dataset.label||btn.textContent;btn.dataset.label=old;btn.textContent=ok?'✓ Đã sao chép':'Chưa sao chép được';btn.classList.toggle('copied',ok);
    setTimeout(()=>{if(btn.isConnected)btn.textContent=old;},2500);}
  if(!ok&&fallbackBox){const ta=el('textarea','aiArea');ta.rows=6;ta.value=t;ta.readOnly=true;
    fallbackBox.replaceChildren(el('div','note','Trình duyệt không cho sao chép tự động. Bôi đen toàn bộ chữ dưới đây rồi sao chép:'),ta);ta.focus();ta.select();}
  return ok;
}
const wzBtn=(label,cls,fn,id)=>{const b=el('button','btn'+(cls?' '+cls:''),label);b.type='button';if(id)b.id=id;b.onclick=fn;return b;};
const wzInp=(id,type,val,attrs)=>{const i=document.createElement('input');i.id=id;i.type=type;i.value=val==null?'':val;Object.assign(i,attrs||{});return i;};
const wzField=(label,input,cls)=>{const l=el('label','aiField'+(cls?' '+cls:''));l.append(el('span','',label),input);return l;};
const wzNav=(...b)=>{const r=el('div','row aiNav');r.append(...b.filter(Boolean));return r;};
const aiPrompt=()=>AiPrompt.buildPrompt(W.form);

/* ---------- Mở, đóng, soạn dở ---------- */
function aiShow(){
  $('#ai').classList.remove('hide');$('#lessonList').classList.add('hide');$('#aiResume').classList.add('hide');$('#pathCards').classList.add('hide');
  $('#imp').classList.add('hide');$('#gateMsg').textContent='';
  wizRender();$('#ai').scrollIntoView({behavior:'smooth',block:'start'});
}
function aiHide(){   // đóng khung, giữ bản đang soạn (sửa bài mà chưa đổi gì thì bỏ luôn)
  if(W.edit!=null&&!aiDirty())aiReset();
  $('#ai').classList.add('hide');$('#ai').replaceChildren();$('#lessonList').classList.remove('hide');$('#pathCards').classList.remove('hide');aiResumeRender();
}
function aiReset(){W=W0();wizSave();aiSetText('');AI.pick.clear();AI.flash='';}
function aiOpen(){   // còn bản soạn dở thì mở tiếp đúng bước đó; đang sửa dở một bài thì hỏi trước khi bỏ
  if(W.edit!=null){if(aiText().trim()&&aiText()!==W.orig&&!confirm('Bạn đang sửa dở bài '+W.edit+'. Bỏ phần sửa đó để soạn bài mới?'))return;aiReset();}
  aiShow();
}
function aiResumeRender(){
  const box=$('#aiResume');if(!box)return;
  if(!aiDirty()||!$('#ai').classList.contains('hide')){box.classList.add('hide');return;}
  const n=W.edit!=null?W.edit:W.form.n;
  const what=W.edit!=null?'Bạn đang sửa dở bài '+n:'Bạn đang soạn dở '+(n?'bài '+n:'một bài')+' bằng AI (bước '+W.step+'/4)';
  const goB=wzBtn('Tiếp tục','small',aiShow);
  const drop=actBtn('Bỏ bản này','Bấm lần nữa để bỏ',()=>{aiReset();aiResumeRender();});
  box.replaceChildren(el('span','','📝 '+what+'.'),goB,drop);box.classList.remove('hide');
}
/* Sửa bài đã có (review: nhờ AI kiểm tra): mở thẳng bước ④. */
function aiEdit(n,review,b){
  const Ls=LESSONS[n];if(!Ls)return;
  if(aiDirty()&&W.edit!==n&&!confirm('Bạn đang có '+(W.edit!=null?'bài '+W.edit+' sửa dở':'một bài soạn dở')+'. Bỏ bản đó để mở bài '+n+'?'))return;
  const L=Object.assign({},Ls,{n}),text=LessonFormat.lessonToText(L);
  if(W.edit!==n||!aiText().trim()){W=Object.assign(W0(),{step:4,edit:n,orig:text,form:{n,name:LessonFormat.lessonName(L)}});aiSetText(text);AI.pick.clear();}
  W.review=!!review;W.step=4;wizSave();AI.flash='';
  if(review)copyText(AiPrompt.buildReviewPrompt(aiText()),b);   // ngay trong lần bấm, trình duyệt mới cho sao chép
  aiShow();
}

/* ---------- Vẽ từng bước ---------- */
function wizRender(){
  const box=$('#ai'),head=el('div','aiHead');
  head.append(el('h3','',W.edit!=null?'✏️ Sửa bài '+W.edit:'🤖 Soạn bài bằng AI'),wzBtn('✕ Đóng','small ghost',aiHide,'aiClose'));
  const out=[head];
  if(W.edit==null){
    const ol=el('ol','wizSteps');
    ['Bài số mấy','Gửi cho AI','Dán câu trả lời','Xuất bản'].forEach((t,i)=>{const li=el('li',i+1<W.step?'done':i+1===W.step?'now':'',t);if(i+1===W.step)li.setAttribute('aria-current','step');ol.append(li);});
    out.push(ol);
  }
  const body=el('div','wizBody');
  [null,step1,step2,step3,step4][W.step](body);
  out.push(body);box.replaceChildren(...out);
}
function wzGo(step){W.step=step;wizSave();wizRender();$('#ai').scrollIntoView({behavior:'smooth',block:'start'});}

function step1(b){
  const f=W.form,c=Object.assign({},AiPrompt.DEF.counts,f.counts||{});
  b.append(el('h4','','Bạn soạn bài số mấy?'));
  const n=wzInp('aiN','number',f.n,{min:13,max:25,placeholder:'18',inputMode:'numeric'});n.className='bigNum';n.setAttribute('aria-label','Số bài');
  const hint=el('div','note aiHint');
  const next=wzBtn('Tiếp →','',()=>wzGo(2),'aiNext');
  const opt=document.createElement('details');opt.className='aiOpt';
  opt.append(el('summary','','Tuỳ chọn thêm (không bắt buộc)'),el('p','note','Không mở thì AI tự lấy tên bài và các điểm ngữ pháp từ giáo trình, soạn 20 câu: 6 trắc nghiệm · 5 sắp xếp · 5 sửa câu sai · 4 điền từ.'));
  const pts=document.createElement('textarea');pts.id='aiPoints';pts.className='aiArea';pts.rows=3;pts.value=f.points||'';pts.placeholder='Mỗi dòng một điểm, ví dụ:\n被 + người làm + động từ + thành phần khác';
  const cnt=el('div','aiGrid four');
  [['aiTn','Trắc nghiệm','tn'],['aiSx','Sắp xếp','sx'],['aiSc','Sửa câu sai','sc'],['aiDt','Điền từ','dt']].forEach(([id,l,k])=>cnt.append(wzField(l,wzInp(id,'number',c[k],{min:0,max:20}))));
  const cl=el('div','aiField');cl.append(el('span','','Số câu mỗi dạng'),cnt);
  opt.append(wzField('Tên bài',wzInp('aiName','text',f.name,{placeholder:'被字句',maxLength:40})),wzField('Điểm ngữ pháp cần luyện',pts),
    cl,wzField('Trình độ',wzInp('aiLevel','text',f.level||AiPrompt.DEF.level)),wzField('Ghi chú thêm cho AI',wzInp('aiNote','text',f.note,{placeholder:'Ví dụ: dùng từ vựng bài 16–17'})));
  if(f.name||f.points||f.note)opt.open=true;
  const sync=()=>{
    const q=id=>b.querySelector('#'+id),v=id=>q(id).value.trim(),num=parseInt(v('aiN'),10);   // chưa gắn vào trang: tìm trong b
    W.form={n:aiLessonOk(num)?num:'',name:v('aiName'),points:q('aiPoints').value,level:v('aiLevel'),note:v('aiNote'),
      counts:{tn:+v('aiTn')||0,sx:+v('aiSx')||0,sc:+v('aiSc')||0,dt:+v('aiDt')||0}};
    wizSave();next.disabled=!W.form.n;
    hint.textContent=!v('aiN')?'Số bài trong giáo trình, từ 13 đến 25.':!aiLessonOk(num)?'Số bài phải từ 13 đến 25.':
      LESSONS[num]?'Bài '+num+' đã có ('+LESSONS[num].title+'). Bài mới sẽ thay bài này khi bạn xuất bản; bài cũ vẫn lấy lại được.':'Bài '+num+' chưa có, sẽ là bài mới.';
    hint.classList.toggle('bad',!!v('aiN')&&!aiLessonOk(num));
  };
  b.append(n,hint,opt,wzNav(next));
  b.querySelectorAll('input,textarea').forEach(i=>i.addEventListener('input',sync));
  n.addEventListener('keydown',e=>{if(e.key==='Enter'&&!next.disabled)next.click();});
  sync();setTimeout(()=>n.focus(),50);
}
function step2(b){
  b.append(el('h4','','Gửi tin nhắn mẫu cho AI'));
  const fb=el('div','aiFallback');
  const cp=wzBtn('📋 Sao chép tin nhắn mẫu','bigBtn',()=>copyText(aiPrompt(),cp,fb),'aiCopy');
  const sites=el('div','row aiSites');
  AI_SITES.forEach(([t,u])=>{const a=el('a','btn small ghost',t+' ↗');a.href=u;a.target='_blank';a.rel='noopener';sites.append(a);});
  const ol=el('ol','howto');
  const li=(...x)=>{const l=document.createElement('li');l.append(...x);ol.append(l);};
  li(el('b','','Bấm sao chép'),cp,fb);
  li(el('b','','Mở AI'),el('span','',' và dán vào ô chat (máy tính: Ctrl + V · điện thoại: bấm giữ → Dán).'),sites);
  li(el('b','','Đính kèm giáo trình hoặc slide'),el('span','',' của bài (nút 📎 hoặc + cạnh ô chat), rồi bấm gửi.'));
  li(el('b','','Chờ AI viết xong'),el('span','',' (khoảng 1–2 phút), rồi bấm Tiếp.'));
  const det=document.createElement('details');det.className='aiPeek';const pre=el('pre','aiPre',aiPrompt());pre.id='aiPromptPre';
  det.append(el('summary','','Xem tin nhắn mẫu'),pre);
  b.append(ol,det,wzNav(wzBtn('← Quay lại','ghost',()=>wzGo(1)),wzBtn('Tiếp →','',()=>wzGo(3),'aiNext')));
}
function step3(b){
  b.append(el('h4','','Dán câu trả lời của AI'));
  b.append(el('p','note','Trong AI, bấm nút Sao chép (📋) ngay dưới câu trả lời, rồi dán vào ô này. Dán xong web tự kiểm tra.'));
  const ta=document.createElement('textarea');ta.id='aiText';ta.className='aiArea mono';ta.rows=10;ta.spellcheck=false;ta.value=aiText();
  ta.placeholder='Dán câu trả lời của AI vào đây (bắt đầu bằng #BÀI …)';
  const msg=el('div','note aiHint');
  const check=()=>{
    aiSetText(ta.value);
    const r=LessonFormat.parseAiText(ta.value);
    if(!r.lesson){msg.textContent=ta.value.trim()?'Chưa thấy câu hỏi nào. Hãy sao chép toàn bộ câu trả lời của AI (nút 📋 dưới câu trả lời), không chỉ một phần.':'Ô đang trống.';msg.classList.add('bad');return;}
    AI.pick.clear();AI.flash='';wzGo(4);
  };
  let t0;ta.addEventListener('input',()=>{clearTimeout(t0);t0=setTimeout(()=>aiSetText(ta.value),300);});
  ta.addEventListener('paste',()=>setTimeout(check,30));
  b.append(ta,msg,wzNav(wzBtn('← Quay lại','ghost',()=>wzGo(2)),wzBtn('Kiểm tra','',check,'aiCheck')));
  setTimeout(()=>ta.focus(),50);
}

/* Ô dán câu AI sửa: có #BÀI thì thay cả bài, chỉ có #CÂU thì thay đúng các câu đó. */
function fixBox(label){
  const w=el('div','aiPaste');
  const ta=document.createElement('textarea');ta.id='aiFix';ta.className='aiArea mono';ta.rows=3;ta.spellcheck=false;
  ta.placeholder=label||'Dán câu trả lời mới của AI vào đây';
  const apply=()=>{
    const v=ta.value;if(!v.trim())return;
    const r=LessonFormat.mergeAiText(aiText(),v),nums=[...new Set([...v.matchAll(/#\s*C[ÂA]U\s*(\d+)/giu)].map(m=>+m[1]))];
    const cur=LessonFormat.parseAiText(aiText()).lesson,whole=/^\s*#\s*B[ÀA]I\s+\d/imu.test(v.replace(/\*\*/g,''))&&!!LessonFormat.parseAiText(v).lesson&&(!cur||nums.length>=cur.qs.length/2);   // AI gửi lại cả bài
    if(whole){aiSetText(v);AI.pick.clear();AI.flash='Đã thay bằng bài AI vừa gửi.';}
    else if(!r.replaced&&!r.added){AI.flash='Không thấy câu nào (khối #CÂU) trong phần vừa dán. Hãy sao chép cả câu trả lời của AI.';AI.flashBad=true;wizRender();return;}
    else{aiSetText(r.text);nums.forEach(x=>AI.pick.delete(x));AI.flash='Đã cập nhật câu '+nums.join(', ')+'.';}
    AI.flashBad=false;W.review=false;wizSave();wizRender();
  };
  ta.addEventListener('paste',()=>setTimeout(apply,30));
  w.append(ta,wzNav(wzBtn('Cập nhật','small',apply,'aiApply')));
  return w;
}
function step4(b){
  const text=aiText(),R=LessonFormat.parseAiText(text),L=R.lesson;
  if(!L){wzGo(3);return;}
  const errs=R.issues.filter(i=>i.level==='err'),warns=R.issues.filter(i=>i.level==='warn'),badQ=L.qs.filter(q=>q.bad).length;
  const edit=W.edit!=null,changed=!edit||text!==W.orig,live=TG.live.includes(L.n);
  const where=i=>(i.where||'Cả bài')+': '+i.msg;
  if(AI.flash)b.append(el('div','aiFlash'+(AI.flashBad?' bad':''),AI.flash));
  /* Nhờ AI kiểm tra: hướng dẫn ngay đầu */
  if(W.review){
    const r=el('div','stepBox');const fb=el('div','aiFallback');
    r.append(el('b','','🤖 Đã sao chép tin nhắn kiểm tra bài '+L.n+'.'),
      el('ol','howto small'));
    const ol=r.querySelector('ol'),li=(...x)=>{const l=document.createElement('li');l.append(...x);ol.append(l);};
    li(el('span','','Mở AI, dán và gửi (không cần gửi giáo trình). '),wzBtn('📋 Sao chép lại','small ghost',e=>copyText(AiPrompt.buildReviewPrompt(text),e.target,fb)));
    li(el('span','','AI chỉ ra chỗ chưa ổn và gửi lại các câu đã sửa. Sao chép câu trả lời, dán vào ô dưới đây.'));
    r.append(fb,fixBox('Dán câu trả lời của AI vào đây'));
    b.append(r);
  }
  /* Tổng kết */
  const sum=el('div','impSum '+(errs.length?'bad':'ok'));
  sum.append(el('b','',L.title+' — '+L.qs.length+' câu'),el('div','',Object.entries(R.stats.count).filter(([,v])=>v).map(([k,v])=>v+' '+k.toLowerCase()).join(' · ')));
  b.append(sum);
  if(live)b.append(el('div','impNote bad','Bài '+L.n+' đang có phòng thi: kết thúc phòng rồi mới xuất bản được.'));
  const pub=wzBtn('Xuất bản bài '+L.n,'bigBtn',aiPublish,'aiGo');pub.disabled=!!errs.length||live||!changed;
  if(errs.length){
    /* Có lỗi: một việc duy nhất */
    const x=el('div','stepBox bad');const fb=el('div','aiFallback');
    x.append(el('b','','🔴 '+(badQ?'Còn '+badQ+' câu cần sửa (tô đỏ bên dưới).':'Còn '+errs.length+' lỗi cần sửa.')+' Nhờ AI sửa giúp:'));
    const ol=el('ol','howto small'),li=(...y)=>{const l=document.createElement('li');l.append(...y);ol.append(l);};
    li(wzBtn('📋 Sao chép tin nhắn sửa lỗi','small',e=>copyText(AiPrompt.buildFixMsg([...errs,...warns]),e.target,fb),'aiCopyFix'),fb);
    li(el('span','','Dán vào cuộc trò chuyện cũ với AI, rồi gửi.'));
    li(el('span','','Sao chép câu trả lời của AI, dán vào ô dưới đây.'));
    const list=el('ul','errList');errs.forEach(i=>list.append(el('li','',where(i))));
    x.append(ol,fixBox(),el('div','note','Các lỗi web tìm thấy:'),list);
    b.append(x);
  }else if(changed){
    const ok=el('div','stepBox ok');
    ok.append(el('b','','✅ Không có lỗi. Xuất bản để dùng bài này trong phòng thi.'),pub);
    if(edit||LESSONS[L.n])ok.append(el('div','note','Thay '+(LESSONS[L.n]?LESSONS[L.n].title:'bài '+L.n)+' đang dùng. Bản cũ vẫn lấy lại được (⋯ → Bản trước).'));
    b.append(ok);
  }else b.append(el('div','stepBox','Chưa có thay đổi. Bấm "🔁 Đổi câu này" ở câu chưa ưng (trong phần xem thử), hoặc đóng lại và chọn "Nhờ AI kiểm tra".'));
  /* Đổi câu chưa ưng */
  if(AI.pick.size){
    const nums=[...AI.pick].sort((a,c)=>a-c),x=el('div','stepBox');const fb=el('div','aiFallback');
    const reason=wzInp('aiReason','text','',{placeholder:'Lý do (không bắt buộc), ví dụ: dễ quá'});
    x.append(el('b','','🔁 Đổi câu '+nums.join(', ')),reason,
      wzNav(wzBtn('📋 Sao chép yêu cầu đổi câu','small',e=>copyText(AiPrompt.buildReplaceMsg(nums,reason.value),e.target,fb),'aiCopyRep'),wzBtn('Bỏ chọn','small ghost',()=>{AI.pick.clear();wizRender();})),
      fb,el('div','note','Dán vào AI, rồi dán câu trả lời vào ô dưới đây.'));
    if(!errs.length&&!W.review)x.append(fixBox());
    b.append(x);
  }else if(!errs.length&&!W.review){
    const more=document.createElement('details');more.className='aiOpt';
    more.append(el('summary','','Chưa ưng? Dán câu AI sửa vào đây'),fixBox());b.append(more);
  }
  /* Lưu ý: không bắt buộc */
  if(warns.length){
    const d=document.createElement('details');d.className='aiOpt';
    const ul=el('ul','errList warn');warns.forEach(i=>ul.append(el('li','',where(i))));
    d.append(el('summary','','🟡 '+warns.length+' lưu ý (không bắt buộc sửa)'),ul);
    if(warns.some(i=>/phồn thể/.test(i.msg)))d.append(wzBtn('Sửa giúp tôi: đổi chữ phồn thể sang giản thể','small ghost',()=>{aiSetText(LessonFormat.toSimp(aiText()));AI.flash='Đã đổi chữ phồn thể sang giản thể.';AI.flashBad=false;wizRender();}));
    b.append(d);
  }
  /* Xem thử */
  const pv=document.createElement('details');pv.className='aiOpt';pv.open=!!errs.length||AI.pick.size>0;
  pv.append(el('summary','','👀 Xem thử '+L.qs.length+' câu'));
  const qs=el('div','impQs');
  L.qs.forEach((q,k)=>{
    const d=document.createElement('details');d.className='impQ'+(q.bad?' bad':'')+(AI.pick.has(q.num)?' picked':'');
    const s=document.createElement('summary');
    s.append(el('span','kind',(k+1)+' · '+qKind(q)),el('span','qt',qText(q)));
    if(q.src)s.append(el('span','row-no','📖 '+q.src));
    const body=impPreview(q,L);
    const on=AI.pick.has(q.num),t=wzBtn(on?'✓ Sẽ đổi · bỏ chọn':'🔁 Đổi câu này','small ghost aiPick',()=>{on?AI.pick.delete(q.num):AI.pick.add(q.num);wizRender();});
    body.append(t);d.append(s,body);qs.append(d);
  });
  pv.append(qs);b.append(pv);
  /* Cuối trang */
  const dl=wzBtn('⬇ Tải file Excel','ghost',async e=>{const x=e.target;x.disabled=true;const u8=await aiMakeXlsx(L);x.disabled=false;
    if(u8)saveBlob(new Blob([u8],{type:XLSX_TYPE}),'bai-'+L.n+'.xlsx');});
  b.append(wzNav(edit?null:wzBtn('← Dán lại từ đầu','ghost',()=>wzGo(3)),errs.length?null:dl,!errs.length&&changed?pub.cloneNode(true):null));
  const p2=b.querySelector('.aiNav #aiGo');if(p2){p2.id='aiGo2';p2.onclick=aiPublish;p2.disabled=pub.disabled;}
  const m=el('div','note aiMsg');m.setAttribute('aria-live','polite');b.append(m);
  AI.flash='';AI.flashBad=false;   // thông báo chỉ hiện một lần
}
async function aiPublish(){
  const R=LessonFormat.parseAiText(aiText()),L=R.lesson,msg=$('#ai .aiMsg');
  if(!L||R.issues.some(i=>i.level==='err'))return;
  document.querySelectorAll('#aiGo,#aiGo2').forEach(x=>{x.disabled=true;x.textContent='Đang xuất bản…';});
  const u8=await aiMakeXlsx(L);   // kèm file Excel dựng từ bài, để "Tải file Excel" sau này
  const lesson={n:L.n,name:L.name,tips:L.tips,forms:L.forms,qs:L.qs.map(q=>{const{row,bad,num,...x}=q;return x;})};
  const r=await adminApi('POST',null,{action:'publishLesson',lesson,file:u8?b64(u8.buffer):null});
  if(!r.ok){msg.textContent=lessonErr(r);document.querySelectorAll('#aiGo,#aiGo2').forEach(x=>{x.disabled=false;x.textContent='Xuất bản bài '+L.n;});return;}
  aiReset();aiHide();
  await lessonsChanged();
  $('#gateMsg').textContent='✅ Đã xuất bản '+r.body.lesson.title+' ('+L.qs.length+' câu). Chọn bài này ở tab Lên lớp để mở phòng thi.';
}

/* File Excel từ bài: điền vào file mẫu (giữ hướng dẫn, danh sách chọn, tô màu, cột Kiểm tra). */
const XLSX_TYPE='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
async function aiMakeXlsx(L){
  try{
    if(!AI.tpl){const r=await fetch('../mau/mau-soan-bai.xlsx');if(!r.ok)return null;AI.tpl=await r.arrayBuffer();}
    return await LessonFormat.writeLessonXlsx(AI.tpl.slice(0),L);
  }catch(e){return null;}
}
$('#aiOpen').onclick=aiOpen;
aiResumeRender();
