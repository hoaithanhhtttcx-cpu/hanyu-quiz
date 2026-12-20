"use strict";
/* Sticker thú cưng (SVG vẽ bằng code): mèo, gấu trúc, thỏ, gấu nâu; vui khi đúng, động viên khi sai. */
const INK='#3a2e22';
const AN={
  cat:{face:'#f2b25f',nose:'#e0768a',patch:false,
    ears:'<path d="M24 46 L27 12 L55 31Z" fill="#f2b25f" stroke="#3a2e22" stroke-width="2.5" stroke-linejoin="round"/><path d="M96 46 L93 12 L65 31Z" fill="#f2b25f" stroke="#3a2e22" stroke-width="2.5" stroke-linejoin="round"/><path d="M32 33 L33 21 L45 30Z" fill="#f7a9b8"/><path d="M88 33 L87 21 L75 30Z" fill="#f7a9b8"/>',
    extra:'<path d="M24 76h-13M25 82l-12 5M96 76h13M95 82l12 5" stroke="#8a5a1c" stroke-width="2" stroke-linecap="round" fill="none"/>'},
  panda:{face:'#ffffff',nose:'#2b2b2b',patch:true,
    ears:'<circle cx="27" cy="31" r="14" fill="#2b2b2b"/><circle cx="93" cy="31" r="14" fill="#2b2b2b"/>',extra:''},
  bunny:{face:'#f6f0ea',nose:'#e0768a',patch:false,
    ears:'<ellipse cx="43" cy="27" rx="11" ry="24" fill="#f6f0ea" stroke="#3a2e22" stroke-width="2.5"/><ellipse cx="77" cy="27" rx="11" ry="24" fill="#f6f0ea" stroke="#3a2e22" stroke-width="2.5"/><ellipse cx="43" cy="29" rx="5" ry="16" fill="#f7a9b8"/><ellipse cx="77" cy="29" rx="5" ry="16" fill="#f7a9b8"/>',extra:''},
  bear:{face:'#c08a58',nose:'#2b2b2b',patch:false,
    ears:'<circle cx="28" cy="34" r="14" fill="#c08a58" stroke="#3a2e22" stroke-width="2.5"/><circle cx="92" cy="34" r="14" fill="#c08a58" stroke="#3a2e22" stroke-width="2.5"/><circle cx="28" cy="34" r="6.5" fill="#e9c39a"/><circle cx="92" cy="34" r="6.5" fill="#e9c39a"/>',
    extra:'<ellipse cx="60" cy="80" rx="15" ry="11" fill="#e9c39a"/>'}
};
function animalSVG(type,mood){
  const a=AN[type],ok=mood==='ok',eye=a.patch?'#ffffff':'#2b2b2b';
  let s='<svg viewBox="0 0 120 120" width="88" height="88" role="img" aria-hidden="true">'+a.ears;
  s+='<ellipse cx="60" cy="70" rx="38" ry="34" fill="'+a.face+'" stroke="'+INK+'" stroke-width="2.5"/>'+a.extra;
  if(a.patch)s+='<ellipse cx="44" cy="67" rx="9" ry="11" fill="#2b2b2b" transform="rotate(20 44 67)"/><ellipse cx="76" cy="67" rx="9" ry="11" fill="#2b2b2b" transform="rotate(-20 76 67)"/>';
  s+='<ellipse cx="34" cy="82" rx="6" ry="4" fill="#f59aa8" opacity=".6"/><ellipse cx="86" cy="82" rx="6" ry="4" fill="#f59aa8" opacity=".6"/>';
  if(ok){
    s+='<path d="M37 67q7-9 14 0M69 67q7-9 14 0" stroke="'+eye+'" stroke-width="3.5" stroke-linecap="round" fill="none"/>';
    s+='<path d="M50 84q10 13 20 0z" fill="#d9566a" stroke="'+INK+'" stroke-width="2" stroke-linejoin="round"/>';
    s+='<path d="M104 18l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5zM14 52l2 4.5 4.5 2-4.5 2-2 4.5-2-4.5-4.5-2 4.5-2z" fill="#f5c542"/>';
  }else{
    s+='<circle cx="44" cy="67" r="4.8" fill="'+eye+'"/><circle cx="76" cy="67" r="4.8" fill="'+eye+'"/>';
    s+=a.patch?'<circle cx="44" cy="67" r="2.4" fill="#2b2b2b"/><circle cx="76" cy="67" r="2.4" fill="#2b2b2b"/>':'<circle cx="45.5" cy="65.5" r="1.5" fill="#fff"/><circle cx="77.5" cy="65.5" r="1.5" fill="#fff"/>';
    s+='<path d="M35 53l13-5M85 53l-13-5" stroke="'+INK+'" stroke-width="3" stroke-linecap="round"/>';
    s+='<path d="M52 89q8-6 16 0" stroke="'+INK+'" stroke-width="3" stroke-linecap="round" fill="none"/>';
    s+='<path d="M98 44q-6 9 0 13q6-4 0-13z" fill="#8ecbf2" stroke="#4a8fbf" stroke-width="1.5"/>';
  }
  s+='<ellipse cx="60" cy="'+(a.patch||type==='bear'?76:74)+'" rx="5" ry="3.6" fill="'+a.nose+'"/>';
  return s+'</svg>';
}
const PH={
  ok:[['太棒了！','Giỏi quá!'],['好样的！','Quá đỉnh!'],['真厉害！','Xuất sắc!'],['答对了！','Chuẩn rồi!']],
  no:[['加油！','Cố lên nhé!'],['差一点儿！','Gần đúng rồi!'],['再试试！','Câu sau sẽ được!']],
  late:[['别着急！','Hết giờ rồi, cố lên!']]
};
let lastAnimal='';
/* seed (số): chọn cố định theo seed, để tải lại màn kết quả vẫn ra cùng sticker. */
function makeSticker(mood,timedOut,seed){
  const fixed=typeof seed==='number'&&isFinite(seed),pick=n=>fixed?Math.abs(Math.floor(seed))%n:Math.floor(Math.random()*n);
  const types=fixed?Object.keys(AN):Object.keys(AN).filter(t=>t!==lastAnimal);
  const type=types[pick(types.length)];lastAnimal=type;
  const list=PH[mood==='ok'?'ok':(timedOut?'late':'no')];
  const p=list[pick(list.length)];
  const d=el('div','stk '+(mood==='ok'?'happy':'oops'));
  const pic=el('div','pic');pic.innerHTML=animalSVG(type,mood);
  const cap=el('div','cap');cap.append(el('div','zh',p[0]),el('div','vi',p[1]));
  d.append(pic,cap);return d;
}
