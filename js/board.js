"use strict";
/* Vẽ bảng xếp hạng và bục top 3 (không lấy dữ liệu; dữ liệu ở js/leaderboard.js hoặc từ phòng thi). */
function podium(rows){
  const w=el('div','podium');
  [1,0,2].forEach(i=>{const r=rows[i];if(!r)return;const c=el('div','pc p'+(i+1));c.append(el('div','pn',r.name),el('div','ps',String(r.score)+' điểm'),el('div','pb',String(i+1)));w.append(c);});
  return w;
}
/* Vẽ bục top 3 và bảng; isMe(r) đánh dấu dòng của mình; noPodium: bảng gọn không có bục.
   Dùng chung cho bảng xếp hạng (ôn tập, giáo viên) và phòng thi. Tên chỉ qua textContent. */
function drawRows(box,rows,isMe,limit,noPodium){
  box.replaceChildren();
  if(!rows.length){box.append(el('p','note','Chưa có kết quả nào.'));return rows;}
  if(!noPodium)box.append(podium(rows));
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
