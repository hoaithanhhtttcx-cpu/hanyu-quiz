"use strict";
/* Bài học soạn bằng file Excel (mẫu: mau/mau-soan-bai.xlsx, dựng bằng scripts/make-template.py).
   Dùng chung cho trình duyệt (trang giáo viên: đọc file, báo lỗi theo dòng, xem thử) và máy chủ (api/admin.js: kiểm tra lại trước khi lưu).
   - readXlsx(arrayBuffer)  -> {tên trang tính: [[ô, ...], ...]}   (chỉ trình duyệt: giải nén bằng DecompressionStream)
   - parseWorkbook(sheets)  -> {lesson, issues:[{level:'err'|'warn', sheet, row, msg, fix?}], stats}
   - cleanLesson(lesson)    -> {lesson} hoặc {error}: kiểm tra cấu trúc, bỏ trường lạ (máy chủ dùng)
   - toSimp(s), tradChars(s): đổi / tìm chữ phồn thể thường gặp. */
(function(root){
const KINDS=['Trắc nghiệm','Sắp xếp','Sửa câu sai','Điền từ'];
const CZ='Chọn từ điền vào chỗ trống: ',FX='Câu này có lỗi. Chọn cách sửa đúng:',OD='Sắp xếp thành câu: “';
const MIN_L=13,MAX_L=25,MAX_Q=40,TIP_LEN=110;

/* Phồn thể -> giản thể: các chữ hay gặp trong giáo trình (không đủ mọi chữ, chỉ để cảnh báo và sửa nhanh). */
const T2S=(()=>{const t='這書們個來說時會對學國為過還長開門東車見樣讓認誰錯題點變邊從後發頭媽愛歡電話買賣謝請問漢語業幾嗎錢飯號間兒師體機筆紙讀寫聽給經種進遠運動員場報紅綠藍黃魚鳥馬龍風雲氣熱實現當應該務辦視覺親記讓與麼們裡裏係歲飛衛處鐘園顏聲樂歷總計劃關係認識難題單雙廣歸遊戲幫則網絡數據帶滿慣臉們視嗎葉鄰備課練習試驗輛張條塊雜誌畫掛擺搬換拿寫腦電燈燒鍋碗麵條餃湯雞蛋';
  const s='这书们个来说时会对学国为过还长开门东车见样让认谁错题点变边从后发头妈爱欢电话买卖谢请问汉语业几吗钱饭号间儿师体机笔纸读写听给经种进远运动员场报红绿蓝黄鱼鸟马龙风云气热实现当应该务办视觉亲记让与么们里里系岁飞卫处钟园颜声乐历总计划关系认识难题单双广归游戏帮则网络数据带满惯脸们视吗叶邻备课练习试验辆张条块杂志画挂摆搬换拿写脑电灯烧锅碗面条饺汤鸡蛋';
  const m={};for(let i=0;i<t.length;i++)if(t[i]!==s[i])m[t[i]]=s[i];return m;})();
const tradChars=s=>[...new Set([...String(s||'')].filter(c=>T2S[c]))];
const toSimp=s=>[...String(s||'')].map(c=>T2S[c]||c).join('');

/* ---------- Đọc .xlsx (zip + XML) trong trình duyệt ---------- */
async function inflateRaw(u8){
  const ds=new DecompressionStream('deflate-raw');
  const buf=await new Response(new Blob([u8]).stream().pipeThrough(ds)).arrayBuffer();
  return new Uint8Array(buf);
}
async function unzip(buf){
  const u8=new Uint8Array(buf),dv=new DataView(buf),files={};
  let e=-1;for(let i=u8.length-22;i>=Math.max(0,u8.length-65558);i--)if(dv.getUint32(i,true)===0x06054b50){e=i;break;}
  if(e<0)throw new Error('notzip');
  let p=dv.getUint32(e+16,true);const n=dv.getUint16(e+10,true),td=new TextDecoder();
  for(let k=0;k<n;k++){
    if(dv.getUint32(p,true)!==0x02014b50)throw new Error('notzip');
    const meth=dv.getUint16(p+10,true),csize=dv.getUint32(p+20,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),off=dv.getUint32(p+42,true);
    const name=td.decode(u8.subarray(p+46,p+46+nl));
    const lnl=dv.getUint16(off+26,true),lxl=dv.getUint16(off+28,true),data=u8.subarray(off+30+lnl+lxl,off+30+lnl+lxl+csize);
    files[name]={meth,data};p+=46+nl+xl+cl;
  }
  return async name=>{const f=files[name];if(!f)return null;const d=f.meth===0?f.data:await inflateRaw(f.data);return td.decode(d);};
}
const colIdx=ref=>{let n=0;for(const c of ref.replace(/\d+/g,''))n=n*26+c.charCodeAt(0)-64;return n-1;};
async function readXlsx(buf){
  const get=await unzip(buf),X=s=>new DOMParser().parseFromString(s,'application/xml');
  const all=(d,tag)=>[...d.getElementsByTagNameNS('*',tag)];
  const txt=n=>all(n,'t').map(t=>t.textContent).join('');
  const ssx=await get('xl/sharedStrings.xml'),ss=ssx?all(X(ssx),'si').map(txt):[];
  const wb=X(await get('xl/workbook.xml')),rels=X(await get('xl/_rels/workbook.xml.rels'));
  const target={};all(rels,'Relationship').forEach(r=>{target[r.getAttribute('Id')]=r.getAttribute('Target');});
  const out={};
  for(const s of all(wb,'sheet')){
    const rid=s.getAttribute('r:id')||s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id');
    let t=target[rid]||'';t=t.startsWith('/')?t.slice(1):'xl/'+t.replace(/^\.\//,'');
    const x=await get(t);if(!x)continue;
    const rows=[];
    for(const r of all(X(x),'row')){
      const ri=parseInt(r.getAttribute('r'),10)-1,row=[];
      for(const c of all(r,'c')){
        const ty=c.getAttribute('t'),v=all(c,'v')[0];let val='';
        if(ty==='s')val=v?ss[parseInt(v.textContent,10)]||'':'';
        else if(ty==='inlineStr')val=txt(c);
        else if(v)val=v.textContent;
        row[colIdx(c.getAttribute('r'))]=val;
      }
      rows[ri]=Array.from(row,v=>v==null?'':String(v));
    }
    out[s.getAttribute('name')]=Array.from(rows,r=>r||[]);
  }
  return out;
}

/* ---------- Từ các trang tính ra bài học ---------- */
const norm=s=>String(s==null?'':s).replace(/\u00a0/g,' ').replace(/\r\n?/g,'\n').trim();
const findSheet=(sheets,word)=>{const k=Object.keys(sheets).find(n=>n.toLowerCase().includes(word));return k?{name:k.replace(/^[^\p{L}]+/u,''),rows:sheets[k]}:null;};
function parseWorkbook(sheets){
  const issues=[],add=(level,sheet,row,msg,fix)=>issues.push({level,sheet,row,msg,fix});
  const info=findSheet(sheets,'thông tin'),qsh=findSheet(sheets,'câu hỏi'),tsh=findSheet(sheets,'khởi động'),fsh=findSheet(sheets,'ghi nhớ');
  if(!qsh){add('err','','','Không thấy trang tính "Câu hỏi". Hãy dùng file mẫu tải từ trang này.');return{lesson:null,issues,stats:null};}
  /* Thông tin bài */
  let n=NaN,name='';
  if(info)for(let i=0;i<info.rows.length;i++){const r=info.rows[i]||[],k=norm(r[1]||r[0]).toLowerCase(),v=norm(r[2]!==undefined&&r[1]!==undefined?r[2]:r[1]);
    if(k==='số bài')n=parseInt(v,10);else if(k==='tên bài')name=v;}
  if(!info)add('err','Thông tin bài','','Không thấy trang tính "Thông tin bài" (số bài, tên bài).');
  else{
    if(!(n>=MIN_L&&n<=MAX_L))add('err','Thông tin bài','','Số bài phải từ '+MIN_L+' đến '+MAX_L+'.');
    if(!name)add('err','Thông tin bài','','Chưa có tên bài, ví dụ 把字句.');
  }
  /* Ghi nhớ */
  const forms={};
  if(fsh)fsh.rows.forEach((r,i)=>{if(i<2||!r)return;const k=norm(r[0]),v=norm(r[1]);if(!k&&!v)return;
    if(!k){add('warn',fsh.name,i+1,'Khung công thức chưa có mã, sẽ bị bỏ qua.');return;}
    if(!/^[a-z0-9_]{1,12}$/.test(k)){add('err',fsh.name,i+1,'Mã "'+k+'" chỉ dùng chữ thường không dấu, số, tối đa 12 ký tự. Ví dụ: ba, cx1.');return;}
    if(!v){add('warn',fsh.name,i+1,'Mã "'+k+'" chưa có công thức, sẽ bị bỏ qua.');return;}
    forms[k]=v;});
  /* Khởi động */
  const tips=[];
  if(tsh)tsh.rows.forEach((r,i)=>{if(i<2||!r)return;const v=norm(r[1]);if(!v)return;
    if(v.length>TIP_LEN)add('warn',tsh.name,i+1,'Mẩu dài '+v.length+' ký tự, học sinh có thể không đọc kịp trong 6 giây (nên dưới '+TIP_LEN+').');
    tips.push(v);});
  if(tips.length>12){add('warn',tsh.name,'','Có '+tips.length+' mẩu, chỉ lấy 12 mẩu đầu.');tips.length=12;}
  /* Câu hỏi: tìm dòng tiêu đề có ô "Dạng", đọc cột theo tên tiêu đề */
  const rows=qsh.rows;let hr=rows.findIndex(r=>r&&norm(r[0])==='Dạng');
  if(hr<0){add('err',qsh.name,'','Không thấy dòng tiêu đề (ô "Dạng"). Đừng xoá hay đổi tên dòng tiêu đề của file mẫu.');return{lesson:null,issues,stats:null};}
  const H=rows[hr].map(norm),ci=h=>{h=h.toLowerCase();const k=H.findIndex(x=>x.toLowerCase()===h);return k>=0||h.length<2?k:H.findIndex(x=>x.toLowerCase().startsWith(h));};
  const C={kind:0,de:ci('Đề'),A:ci('A'),B:ci('B'),C:ci('C'),D:ci('D'),ans:ci('Đáp án'),w:ci('Mảnh ghép'),alt:ci('Cách xếp khác'),e:ci('Giải thích'),f:ci('Ghi nhớ'),lim:ci('Thời gian')};
  const qs=[],count={};KINDS.forEach(k=>count[k]=0);
  for(let i=hr+1;i<rows.length;i++){
    const r=rows[i]||[],g=c=>c>=0?norm(r[c]):'',line=i+1,err=(m,fix)=>add('err',qsh.name,line,m,fix),warn=(m,fix)=>add('warn',qsh.name,line,m,fix);
    const kind=g(C.kind),de=g(C.de),opts=[g(C.A),g(C.B),g(C.C),g(C.D)],ans=g(C.ans).toUpperCase(),wraw=g(C.w),e=g(C.e),f=g(C.f),limRaw=g(C.lim);
    if(!kind&&!de&&!opts.some(Boolean)&&!wraw&&!e)continue;   // dòng trống
    if(!kind){err('Chưa chọn Dạng (Trắc nghiệm, Sắp xếp, Sửa câu sai hoặc Điền từ).');continue;}
    if(!KINDS.includes(kind)){err('Dạng "'+kind+'" không có. Chọn trong danh sách: '+KINDS.join(', ')+'.');continue;}
    const before=issues.length;
    if(!de)err(kind==='Sắp xếp'?'Thiếu nghĩa tiếng Việt của câu (cột Đề / câu).':kind==='Sửa câu sai'?'Thiếu câu SAI cần sửa (cột Đề / câu).':'Thiếu đề / câu hỏi.');
    let lim;
    if(limRaw){lim=Math.round(Number(limRaw));if(!(lim>=5&&lim<=120)){err('Thời gian "'+limRaw+'" phải là số giây từ 5 đến 120, hoặc để trống.');lim=undefined;}}
    if(!e)warn('Chưa có giải thích. Học sinh trả lời xong sẽ không biết vì sao đúng/sai.');
    let fk;if(f){if(forms[f])fk=f;else warn('Mã Ghi nhớ "'+f+'" không có trong trang "Ghi nhớ", khung này sẽ không hiện.');}
    let q;
    if(kind==='Sắp xếp'){
      const w=wraw.split('/').map(norm).filter(Boolean);
      if(!wraw)err('Thiếu mảnh ghép. Viết câu đúng, cách các mảnh bằng dấu / , ví dụ: 楼下 / 上来 / 一个 / 人');
      else if(w.length<3)err('Chỉ có '+w.length+' mảnh ghép. Cần ít nhất 3 mảnh, cách nhau bằng dấu / , ví dụ: 楼下 / 上来 / 一个 / 人');
      else if(w.length>12)err('Có '+w.length+' mảnh ghép, nhiều quá (tối đa 12).');
      const key=a=>a.slice().sort().join('\u0001'),alts=[];
      for(const a of (C.alt>=0?g(C.alt):'').split('|').map(s=>s.split('/').map(norm).filter(Boolean)).filter(a=>a.length)){
        if(key(a)!==key(w))warn('Một "cách xếp khác" không dùng đúng các mảnh ghép ('+a.join(' / ')+'), sẽ bị bỏ qua.');else alts.push(a);
      }
      q={t:'order',q:OD+de+'”',w,e,alts};if(lim)q.lim=lim;
    }else{
      const miss=['A','B','C','D'].filter((_,k)=>!opts[k]);
      if(miss.length)err('Thiếu lựa chọn '+miss.join(', ')+'. Cần đủ 4 lựa chọn A–D.');
      else{const seen={};opts.forEach((o,k)=>{if(seen[o])err('Lựa chọn '+'ABCD'[seen[o]-1]+' và '+'ABCD'[k]+' giống nhau ("'+o+'").');seen[o]=k+1;});}
      if(!ans)err('Chưa chọn Đáp án (A, B, C hoặc D).');else if(!'ABCD'.includes(ans)||ans.length!==1)err('Đáp án "'+ans+'" phải là A, B, C hoặc D.');
      const a=Math.max(0,'ABCD'.indexOf(ans));
      if(kind==='Điền từ'){
        if(de&&!/_{2,}/.test(de))err('Đề Điền từ chưa có chỗ trống. Thêm ____ (4 dấu gạch dưới) vào chỗ cần điền.');
        q={t:'mc',q:CZ+de.replace(/_{2,}/g,'____'),o:opts,a,e,k:'Điền từ',s:null,lim:lim||15};
      }else if(kind==='Sửa câu sai')q={t:'mc',q:FX,o:opts,a,e,k:'Sửa câu sai',s:de,lim:lim||25};
      else{q={t:'mc',q:de,o:opts,a,e};if(lim)q.lim=lim;}
    }
    if(fk)q.f=fk;
    const tr=tradChars([de,...opts,wraw,e].join(''));
    if(tr.length)warn('Có chữ phồn thể: '+tr.map(c=>c+' → '+T2S[c]).join(', ')+'.',{row:i,cols:[C.de,C.A,C.B,C.C,C.D,C.w,C.e]});
    count[kind]++;
    q.row=line;q.bad=issues.slice(before).some(x=>x.level==='err');
    qs.push(q);
  }
  if(!qs.length)add('err',qsh.name,'','Chưa có câu hỏi nào.');
  if(qs.length>MAX_Q)add('err',qsh.name,'','Có '+qs.length+' câu, tối đa '+MAX_Q+' câu một bài.');
  const want={'Trắc nghiệm':6,'Sắp xếp':5,'Sửa câu sai':5,'Điền từ':4};
  if(qs.length&&KINDS.some(k=>count[k]!==want[k]))add('warn',qsh.name,'','Khác khuôn gợi ý 6 trắc nghiệm · 5 sắp xếp · 5 sửa câu sai · 4 điền từ. Vẫn xuất bản được.');
  const tipTr=tradChars(tips.join('')+Object.values(forms).join(''));
  if(tipTr.length)add('warn','Khởi động / Ghi nhớ','','Có chữ phồn thể: '+tipTr.map(c=>c+' → '+T2S[c]).join(', ')+'.');
  const lesson={n,title:'Bài '+n+' · '+name,name,tips,forms,qs};
  return{lesson,issues,stats:{count,total:qs.length}};
}

/* ---------- Kiểm tra cấu trúc (máy chủ): chỉ giữ trường đã biết ---------- */
const str=(v,max)=>typeof v==='string'&&v.length<=max;
function cleanLesson(L){
  if(!L||typeof L!=='object')return{error:'body'};
  const n=parseInt(L.n,10);if(!(n>=MIN_L&&n<=MAX_L))return{error:'lesson'};
  const name=String(L.name||'').trim();if(!name||name.length>40)return{error:'name'};
  const tips=Array.isArray(L.tips)?L.tips:[];if(tips.length>12||!tips.every(t=>str(t,300)&&t))return{error:'tips'};
  const forms={},fin=L.forms&&typeof L.forms==='object'?L.forms:{};
  const fk=Object.keys(fin);if(fk.length>20)return{error:'forms'};
  for(const k of fk){if(!/^[a-z0-9_]{1,12}$/.test(k)||!str(fin[k],300)||!fin[k])return{error:'forms'};forms[k]=fin[k];}
  const qin=Array.isArray(L.qs)?L.qs:[];if(!qin.length||qin.length>MAX_Q)return{error:'qs'};
  const qs=[];
  for(const x of qin){
    if(!x||typeof x!=='object')return{error:'q'};
    const e=typeof x.e==='string'?x.e:'';if(e.length>800)return{error:'q'};
    let q;
    if(x.t==='order'){
      if(!str(x.q,400)||!Array.isArray(x.w)||x.w.length<2||x.w.length>12||!x.w.every(w=>str(w,60)&&w))return{error:'q'};
      const key=a=>a.slice().sort().join('\u0001'),alts=Array.isArray(x.alts)?x.alts:[];
      if(alts.length>5||!alts.every(a=>Array.isArray(a)&&a.every(w=>typeof w==='string')&&key(a)===key(x.w)))return{error:'q'};
      q={t:'order',q:x.q,w:x.w.slice(),e,alts:alts.map(a=>a.slice())};
    }else if(x.t==='mc'){
      if(!str(x.q,400)||!x.q||!Array.isArray(x.o)||x.o.length!==4||!x.o.every(o=>str(o,200)&&o)||new Set(x.o).size!==4)return{error:'q'};
      const a=x.a;if(!Number.isInteger(a)||a<0||a>3)return{error:'q'};
      q={t:'mc',q:x.q,o:x.o.slice(),a,e};
      if(x.k!==undefined){if(x.k!=='Điền từ'&&x.k!=='Sửa câu sai')return{error:'q'};q.k=x.k;q.s=x.s==null?null:String(x.s);if(q.s&&q.s.length>300)return{error:'q'};}
    }else return{error:'q'};
    if(x.lim!==undefined){const l=x.lim;if(!Number.isInteger(l)||l<5||l>120)return{error:'q'};q.lim=l;}
    if(x.f!==undefined){if(!forms[x.f])return{error:'q'};q.f=x.f;}
    qs.push(q);
  }
  return{lesson:{n,title:'Bài '+n+' · '+name,name,tips,forms,qs}};
}

const EXPORTS={KINDS,readXlsx,parseWorkbook,cleanLesson,tradChars,toSimp,T2S};
if(typeof module!=='undefined'&&module.exports)module.exports=EXPORTS;else root.LessonFormat=EXPORTS;
})(typeof window!=='undefined'?window:globalThis);
